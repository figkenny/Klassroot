import { sql } from "kysely";
import { db } from "../../helpers/db";
import { HttpError } from "../../helpers/HttpError";
import { notify } from "../../helpers/notify";
import { getDeskAccess } from "../../helpers/supportAgents";
import { runEndpoint } from "../../helpers/runEndpoint";
import { schema, type OutputType } from "./reply_POST.schema";

// A reply in a complaint's conversation: from the member who sent it, or from the support team.
export async function handle(request: Request) {
  return runEndpoint(request, { rule: "any", schema }, async (actor, input) => {
    const t = await db.selectFrom("supportTickets").selectAll().where("id", "=", input.ticketId).executeTakeFirst();
    if (!t) throw new HttpError(404, "Request not found");
    const access = await getDeskAccess(actor);
    const isOwner = t.userId === actor.id;
    const staffAllowed = access.isAdmin || (access.isAgent && (t.assignedTo === actor.id || t.assignedTo === null));
    if (!isOwner && !staffAllowed) throw new HttpError(404, "Request not found");
    const asStaff = !isOwner && staffAllowed;

    const recent = await db
      .selectFrom("ticketMessages")
      .select(sql<number>`count(*)::int`.as("n"))
      .where("authorId", "=", actor.id)
      .where("createdAt", ">", new Date(Date.now() - 60_000))
      .executeTakeFirstOrThrow();
    if (recent.n >= 10) throw new HttpError(429, "You're sending messages too quickly. Please wait a minute.");

    await db.transaction().execute(async (trx) => {
      await trx.insertInto("ticketMessages").values({ ticketId: t.id, authorId: actor.id, body: input.body, isStaff: asStaff }).execute();
      if (asStaff) {
        // the first staff reply puts the complaint "in progress" and (if nobody had it) makes this agent the owner
        await trx
          .updateTable("supportTickets")
          .set({
            status: t.status === "open" ? "in_progress" : t.status,
            assignedTo: t.assignedTo ?? (access.isAgent ? actor.id : null),
            updatedAt: new Date(),
          })
          .where("id", "=", t.id)
          .execute();
      } else {
        // a member writing back re-opens a resolved complaint
        await trx
          .updateTable("supportTickets")
          .set({ status: t.status === "resolved" ? "open" : t.status, resolvedAt: null, updatedAt: new Date() })
          .where("id", "=", t.id)
          .execute();
      }
    });

    if (asStaff) {
      await notify(t.userId, {
        type: "support_reply",
        title: `New reply on your complaint #${t.id}`,
        body: input.body.length > 120 ? input.body.slice(0, 120) + "…" : input.body,
        link: "/support",
      });
    } else if (t.assignedTo) {
      await notify(t.assignedTo, {
        type: "support_reply",
        title: `${actor.displayName} replied on #${t.id}`,
        body: input.body.length > 120 ? input.body.slice(0, 120) + "…" : input.body,
        link: "/support-desk",
      });
    }
    return { ok: true } satisfies OutputType;
  });
}