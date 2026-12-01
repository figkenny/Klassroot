import { sql } from "kysely";
import { db } from "../../helpers/db";
import { requireStaff } from "../../helpers/supportAgents";
import { runEndpoint } from "../../helpers/runEndpoint";
import { schema, type OutputType } from "./desk_GET.schema";

// The support desk. Representatives see their own complaints plus any that nobody has taken yet; admins see everything.
export async function handle(request: Request) {
  return runEndpoint(request, { rule: "any", schema }, async (actor, input) => {
    const access = await requireStaff(actor);

    let q = db
      .selectFrom("supportTickets")
      .innerJoin("users as u", "u.id", "supportTickets.userId")
      .leftJoin("users as a", "a.id", "supportTickets.assignedTo")
      .select([
        "supportTickets.id",
        "supportTickets.kind",
        "supportTickets.category",
        "supportTickets.subject",
        "supportTickets.status",
        "supportTickets.createdAt",
        "supportTickets.updatedAt",
        "u.displayName as userName",
        "a.displayName as assignedToName",
      ])
      .orderBy("supportTickets.updatedAt", "desc")
      .limit(100);

    if (input.view === "resolved") q = q.where("supportTickets.status", "=", "resolved");
    else q = q.where("supportTickets.status", "<>", "resolved");
    if (input.view === "unassigned") q = q.where("supportTickets.assignedTo", "is", null);
    else if (input.view === "mine") q = q.where("supportTickets.assignedTo", "=", actor.id);
    else if (!access.isAdmin) {
      q = q.where((eb) => eb.or([eb("supportTickets.assignedTo", "=", actor.id), eb("supportTickets.assignedTo", "is", null)]));
    }
    if (input.view === "resolved" && !access.isAdmin) q = q.where("supportTickets.assignedTo", "=", actor.id);

    const rows = await q.execute();
    const counts = await db
      .selectFrom("supportTickets")
      .select([
        sql<number>`count(*) filter (where status <> 'resolved' and assigned_to is null)::int`.as("unassigned"),
        sql<number>`count(*) filter (where status <> 'resolved' and assigned_to = ${actor.id})::int`.as("mine"),
        sql<number>`count(*) filter (where status <> 'resolved')::int`.as("open"),
      ])
      .executeTakeFirstOrThrow();

    return {
      items: rows.map((r) => ({
        ...r,
        createdAt: new Date(r.createdAt).toISOString(),
        updatedAt: new Date(r.updatedAt).toISOString(),
      })),
      counts: access.isAdmin ? counts : { ...counts, open: counts.mine + counts.unassigned },
      isAdmin: access.isAdmin,
    } satisfies OutputType;
  });
}