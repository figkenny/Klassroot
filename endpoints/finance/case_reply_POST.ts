import { db } from "../../helpers/db";
import { getFinanceAccess, notifyFinanceTeam } from "../../helpers/financeTeam";
import { HttpError } from "../../helpers/HttpError";
import { notify } from "../../helpers/notify";
import { runEndpoint } from "../../helpers/runEndpoint";
import { schema, type OutputType } from "./case_reply_POST.schema";

// Finance and the representative who opened the case write back and forth. A reply re-opens a resolved case.
export async function handle(request: Request) {
  return runEndpoint(request, { rule: "any", schema }, async (actor, input) => {
    const c = await db.selectFrom("financeCases").select(["id", "openedBy", "subject"]).where("id", "=", input.caseId).executeTakeFirst();
    if (!c) throw new HttpError(404, "Case not found");
    const fin = await getFinanceAccess(actor);
    if (!fin.isStaff && c.openedBy !== actor.id) throw new HttpError(404, "Case not found");

    await db.transaction().execute(async (trx) => {
      await trx.insertInto("financeCaseMessages").values({ caseId: c.id, senderId: actor.id, body: input.body }).execute();
      await trx.updateTable("financeCases").set({ status: "open", updatedAt: new Date() }).where("id", "=", c.id).execute();
    });

    if (fin.isStaff && c.openedBy !== actor.id) {
      await notify(c.openedBy, { type: "finance_case", title: "Finance replied to your complaint", body: c.subject, link: "/finance" });
    } else {
      await notifyFinanceTeam({ type: "finance_case", title: "A representative replied", body: c.subject, link: "/finance" }, actor.id);
    }
    return { ok: true } satisfies OutputType;
  });
}
