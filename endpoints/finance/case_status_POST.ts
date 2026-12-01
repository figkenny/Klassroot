import { db } from "../../helpers/db";
import { requireFinance } from "../../helpers/financeTeam";
import { HttpError } from "../../helpers/HttpError";
import { notify } from "../../helpers/notify";
import { runEndpoint } from "../../helpers/runEndpoint";
import { schema, type OutputType } from "./case_status_POST.schema";

export async function handle(request: Request) {
  return runEndpoint(request, { rule: "any", schema }, async (actor, input) => {
    await requireFinance(actor);
    const c = await db
      .updateTable("financeCases")
      .set({ status: input.status, updatedAt: new Date() })
      .where("id", "=", input.caseId)
      .returning(["openedBy", "subject"])
      .executeTakeFirst();
    if (!c) throw new HttpError(404, "Case not found");
    if (input.status === "resolved" && c.openedBy !== actor.id) {
      await notify(c.openedBy, { type: "finance_case", title: "Finance resolved your complaint", body: c.subject, link: "/finance" });
    }
    return { ok: true } satisfies OutputType;
  });
}
