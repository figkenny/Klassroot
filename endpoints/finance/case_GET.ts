import { db } from "../../helpers/db";
import { getFinanceAccess } from "../../helpers/financeTeam";
import { HttpError } from "../../helpers/HttpError";
import { publicName } from "../../helpers/publicName";
import { runEndpoint } from "../../helpers/runEndpoint";
import { schema, type OutputType } from "./case_GET.schema";

export async function handle(request: Request) {
  return runEndpoint(request, { rule: "any", schema }, async (actor, input) => {
    const c = await db
      .selectFrom("financeCases")
      .innerJoin("users", "users.id", "financeCases.openedBy")
      .select([
        "financeCases.id",
        "financeCases.subject",
        "financeCases.status",
        "financeCases.memberEmail",
        "financeCases.withdrawalId",
        "financeCases.openedBy",
        "financeCases.createdAt",
        "users.displayName as openedByName",
        "users.role as openedByRole",
      ])
      .where("financeCases.id", "=", input.id)
      .executeTakeFirst();
    if (!c) throw new HttpError(404, "Case not found");
    const fin = await getFinanceAccess(actor);
    if (!fin.isStaff && c.openedBy !== actor.id) throw new HttpError(404, "Case not found");

    const msgs = await db
      .selectFrom("financeCaseMessages")
      .innerJoin("users", "users.id", "financeCaseMessages.senderId")
      .leftJoin("financeTeam", "financeTeam.userId", "financeCaseMessages.senderId")
      .select([
        "financeCaseMessages.id",
        "financeCaseMessages.body",
        "financeCaseMessages.senderId",
        "financeCaseMessages.createdAt",
        "users.displayName as authorName",
        "users.role as authorRole",
        "financeTeam.role as financeRole",
      ])
      .where("financeCaseMessages.caseId", "=", c.id)
      .orderBy("financeCaseMessages.id")
      .limit(300)
      .execute();

    return {
      id: c.id,
      subject: c.subject,
      status: c.status,
      memberEmail: c.memberEmail,
      withdrawalId: c.withdrawalId,
      openedByName: publicName({ role: c.openedByRole, displayName: c.openedByName }, "user"),
      createdAt: new Date(c.createdAt).toISOString(),
      isFinance: fin.isStaff,
      messages: msgs.map((m) => ({
        id: m.id,
        body: m.body,
        authorName: publicName({ role: m.authorRole, displayName: m.authorName }, "user"),
        fromFinance: m.financeRole !== null || m.authorRole === "admin",
        mine: m.senderId === actor.id,
        createdAt: new Date(m.createdAt).toISOString(),
      })),
    } satisfies OutputType;
  });
}
