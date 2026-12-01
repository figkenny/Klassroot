import { db } from "../../helpers/db";
import { HttpError } from "../../helpers/HttpError";
import { logAudit } from "../../helpers/logAudit";
import { notify } from "../../helpers/notify";
import { isSupportAgent } from "../../helpers/supportAgents";
import { runEndpoint } from "../../helpers/runEndpoint";
import { schema, type OutputType } from "./assign_POST.schema";

// Admin moves a complaint to a different representative (or back to the unassigned pool).
export async function handle(request: Request) {
  return runEndpoint(request, { rule: "admin", schema }, async (actor, input) => {
    if (input.agentId !== null && !(await isSupportAgent(input.agentId))) throw new HttpError(400, "That person isn't on the support team.");
    const t = await db.selectFrom("supportTickets").select(["id", "subject"]).where("id", "=", input.ticketId).executeTakeFirst();
    if (!t) throw new HttpError(404, "Request not found");
    await db.updateTable("supportTickets").set({ assignedTo: input.agentId, updatedAt: new Date() }).where("id", "=", t.id).execute();
    await logAudit(db, { actorId: actor.id, action: "support.reassigned", targetType: "ticket", targetId: t.id, detail: `to ${input.agentId ?? "nobody"}` });
    if (input.agentId) {
      await notify(input.agentId, { type: "support", title: "A complaint was assigned to you", body: t.subject, link: "/support-desk" });
    }
    return { ok: true } satisfies OutputType;
  });
}