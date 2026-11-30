import { db } from "../../helpers/db";
import { HttpError } from "../../helpers/HttpError";
import { getDeskAccess } from "../../helpers/supportAgents";
import { runEndpoint } from "../../helpers/runEndpoint";
import { getAliases, shownName } from "../../helpers/aliases";
import { schema, type OutputType } from "./ticket_GET.schema";

// One complaint with its whole conversation. Visible to the member who sent it, the representative handling it
// (or any representative while it is unassigned), and admins.
export async function handle(request: Request) {
  return runEndpoint(request, { rule: "any", schema }, async (actor, input) => {
    const t = await db.selectFrom("supportTickets").selectAll().where("id", "=", input.id).executeTakeFirst();
    if (!t) throw new HttpError(404, "Request not found");
    const access = await getDeskAccess(actor);
    const isOwner = t.userId === actor.id;
    const canStaff = access.isAdmin || (access.isAgent && (t.assignedTo === actor.id || t.assignedTo === null));
    if (!isOwner && !canStaff) throw new HttpError(404, "Request not found");

    const [msgs, people] = await Promise.all([
      db
        .selectFrom("ticketMessages")
        .innerJoin("users", "users.id", "ticketMessages.authorId")
        .select(["ticketMessages.id", "ticketMessages.body", "ticketMessages.isStaff", "ticketMessages.authorId", "users.displayName as authorName", "users.role as authorRole", "ticketMessages.createdAt"])
        .where("ticketMessages.ticketId", "=", t.id)
        .orderBy("ticketMessages.id")
        .limit(300)
        .execute(),
      db
        .selectFrom("users")
        .select(["id", "displayName", "role"])
        .where("id", "in", [t.userId, ...(t.assignedTo ? [t.assignedTo] : [])])
        .execute(),
    ]);
    // the member never sees an admin's real name (replies show as "Klassroot") nor the real name of a representative with a private identity
    const aliases = await getAliases([t.userId, ...(t.assignedTo ? [t.assignedTo] : []), ...msgs.map((m) => m.authorId)]);
    const name = (id: number | null) => {
      const p = people.find((x) => x.id === id);
      return p ? shownName(aliases, p, actor.role) : null;
    };

    return {
      id: t.id,
      kind: t.kind,
      category: t.category,
      subject: t.subject,
      status: t.status,
      createdAt: new Date(t.createdAt).toISOString(),
      updatedAt: new Date(t.updatedAt).toISOString(),
      userName: name(t.userId) ?? "Member",
      assignedToId: t.assignedTo,
      assignedToName: name(t.assignedTo),
      // the complaint itself is the first message
      messages: [
        { id: 0, body: t.message, isStaff: false, authorName: name(t.userId) ?? "Member", createdAt: new Date(t.createdAt).toISOString() },
        ...msgs.map(({ authorRole, authorId, ...m }) => ({
          ...m,
          authorName: shownName(aliases, { id: authorId, role: authorRole, displayName: m.authorName }, actor.role),
          createdAt: new Date(m.createdAt).toISOString(),
        })),
      ],
      isOwner,
      canStaff,
      isAdmin: access.isAdmin,
    } satisfies OutputType;
  });
}