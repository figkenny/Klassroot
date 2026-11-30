import { sql } from "kysely";
import { db } from "../../helpers/db";
import { getFinanceAccess } from "../../helpers/financeTeam";
import { HttpError } from "../../helpers/HttpError";
import { publicName } from "../../helpers/publicName";
import { isSupportAgent } from "../../helpers/supportAgents";
import { runEndpoint } from "../../helpers/runEndpoint";
import { schema, type OutputType } from "./cases_GET.schema";

// Payment complaints passed from customer service to Finance. Finance and admins see all; a representative sees
// only the cases they opened.
export async function handle(request: Request) {
  return runEndpoint(request, { rule: "any", schema }, async (actor, input) => {
    const fin = await getFinanceAccess(actor);
    const agent = !fin.isStaff && (await isSupportAgent(actor.id));
    if (!fin.isStaff && !agent) throw new HttpError(403, "This area is for customer service and the Finance Department.");

    let q = db
      .selectFrom("financeCases")
      .innerJoin("users", "users.id", "financeCases.openedBy")
      .select([
        "financeCases.id",
        "financeCases.subject",
        "financeCases.status",
        "financeCases.memberEmail",
        "financeCases.withdrawalId",
        "financeCases.updatedAt",
        "users.displayName as openedByName",
        "users.role as openedByRole",
        sql<string>`coalesce((select m.body from finance_case_messages m where m.case_id = finance_cases.id order by m.id desc limit 1), '')`.as("lastMessage"),
      ])
      .orderBy("financeCases.updatedAt", "desc")
      .limit(200);
    if (input.status) q = q.where("financeCases.status", "=", input.status);
    if (!fin.isStaff) q = q.where("financeCases.openedBy", "=", actor.id);
    const rows = await q.execute();
    return {
      isFinance: fin.isStaff,
      items: rows.map((r) => ({
        id: r.id,
        subject: r.subject,
        status: r.status,
        openedByName: publicName({ role: r.openedByRole, displayName: r.openedByName }, "user"),
        memberEmail: r.memberEmail,
        withdrawalId: r.withdrawalId,
        updatedAt: new Date(r.updatedAt).toISOString(),
        lastMessage: r.lastMessage.slice(0, 140),
      })),
    } satisfies OutputType;
  });
}
