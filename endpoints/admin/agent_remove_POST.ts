import { db } from "../../helpers/db";
import { HttpError } from "../../helpers/HttpError";
import { logAudit } from "../../helpers/logAudit";
import { notify } from "../../helpers/notify";
import { pickAgent } from "../../helpers/supportAgents";
import { runEndpoint } from "../../helpers/runEndpoint";
import { schema, type OutputType } from "./agent_remove_POST.schema";

// Admin removes someone from the support team. Their unresolved complaints are handed to the remaining team
// (or back to the unassigned pool when nobody is left).
export async function handle(request: Request) {
  return runEndpoint(request, { rule: "admin", schema }, async (actor, input) => {
    const removed = await db.deleteFrom("supportAgents").where("userId", "=", input.userId).returning("userId").executeTakeFirst();
    if (!removed) throw new HttpError(404, "That person isn't on the support team.");

    const open = await db
      .selectFrom("supportTickets")
      .select("id")
      .where("assignedTo", "=", input.userId)
      .where("status", "<>", "resolved")
      .execute();
    for (const t of open) {
      const next = await pickAgent();
      await db.updateTable("supportTickets").set({ assignedTo: next, updatedAt: new Date() }).where("id", "=", t.id).execute();
      if (next) await notify(next, { type: "support", title: "A complaint was assigned to you", body: `Complaint #${t.id}`, link: "/support-desk" });
    }
    await logAudit(db, { actorId: actor.id, action: "support.agent_removed", targetType: "user", targetId: input.userId, detail: `${open.length} open complaints reassigned` });
    await notify(input.userId, { type: "support_team", title: "You left the customer support team", body: "You no longer receive member complaints." });
    return { reassigned: open.length } satisfies OutputType;
  });
}