import { db } from "../../helpers/db";
import { getFinanceAccess, notifyFinanceTeam } from "../../helpers/financeTeam";
import { HttpError } from "../../helpers/HttpError";
import { isSupportAgent } from "../../helpers/supportAgents";
import { runEndpoint } from "../../helpers/runEndpoint";
import { schema, type OutputType } from "./case_create_POST.schema";

export async function handle(request: Request) {
  return runEndpoint(request, { rule: "any", schema }, async (actor, input) => {
    const fin = await getFinanceAccess(actor);
    if (!fin.isStaff && !(await isSupportAgent(actor.id))) {
      throw new HttpError(403, "Only customer service representatives can pass payment complaints to Finance.");
    }
    const id = await db.transaction().execute(async (trx) => {
      const c = await trx
        .insertInto("financeCases")
        .values({ openedBy: actor.id, subject: input.subject, memberEmail: input.memberEmail ?? null, withdrawalId: input.withdrawalId ?? null })
        .returning("id")
        .executeTakeFirstOrThrow();
      await trx.insertInto("financeCaseMessages").values({ caseId: c.id, senderId: actor.id, body: input.body }).execute();
      return c.id;
    });
    await notifyFinanceTeam(
      { type: "finance_case", title: "New payment complaint", body: input.subject, link: "/finance" },
      actor.id
    );
    return { id } satisfies OutputType;
  });
}
