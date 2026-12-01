import { db } from "../../helpers/db";
import { HttpError } from "../../helpers/HttpError";
import { logAudit } from "../../helpers/logAudit";
import { notify } from "../../helpers/notify";
import { requireStaff } from "../../helpers/supportAgents";
import { runEndpoint } from "../../helpers/runEndpoint";
import { schema, type OutputType } from "./status_POST.schema";

// The support team marks a complaint as being worked on, or as resolved.
export async function handle(request: Request) {
  return runEndpoint(request, { rule: "any", schema }, async (actor, input) => {
    const access = await requireStaff(actor);
    const t = await db.selectFrom("supportTickets").select(["id", "userId", "assignedTo", "kind", "subject"]).where("id", "=", input.ticketId).executeTakeFirst();
    if (!t || (!access.isAdmin && t.assignedTo !== null && t.assignedTo !== actor.id)) throw new HttpError(404, "Request not found");

    await db
      .updateTable("supportTickets")
      .set({
        status: input.status,
        assignedTo: t.assignedTo ?? (access.isAgent ? actor.id : null),
        resolvedBy: input.status === "resolved" ? actor.id : null,
        resolvedAt: input.status === "resolved" ? new Date() : null,
        updatedAt: new Date(),
      })
      .where("id", "=", t.id)
      .execute();
    if (input.status === "resolved") {
      await logAudit(db, { actorId: actor.id, action: t.kind === "dispute" ? "dispute.resolved" : "support.resolved", targetType: "ticket", targetId: t.id, detail: t.subject });
      await notify(t.userId, {
        type: "support_resolved",
        title: `Your complaint #${t.id} was marked resolved`,
        body: "If it isn't fixed, reply on the Support page and it will be re-opened.",
        link: "/support",
      });
    }
    return { ok: true } satisfies OutputType;
  });
}