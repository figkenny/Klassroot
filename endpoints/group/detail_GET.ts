import { db } from "../../helpers/db";
import { HttpError } from "../../helpers/HttpError";
import { getAliases, shownAvatar, shownName } from "../../helpers/aliases";
import { GROUP_MESSAGE_COLUMNS, requireMember, toGroupMessages } from "../../helpers/groups";
import { runEndpoint } from "../../helpers/runEndpoint";
import { schema, type OutputType } from "./detail_GET.schema";

export async function handle(request: Request) {
  return runEndpoint(request, { rule: "any", schema }, async (actor, input) => {
    const role = await requireMember(input.groupId, actor.id);
    const group = await db.selectFrom("chatGroups").select(["id", "name", "createdBy", "inviteCode"]).where("id", "=", input.groupId).executeTakeFirst();
    if (!group) throw new HttpError(404, "That group was not found");

    const memberRows = await db
      .selectFrom("chatGroupMembers")
      .innerJoin("users", "users.id", "chatGroupMembers.userId")
      .select(["users.id as userId", "users.displayName", "users.role as userRole", "users.avatarUrl", "chatGroupMembers.role"])
      .where("chatGroupMembers.groupId", "=", input.groupId)
      .orderBy("chatGroupMembers.joinedAt")
      .execute();
    const aliases = await getAliases(memberRows.map((m) => m.userId));
    const members = memberRows
      .map((m) => {
        const who = { id: m.userId, role: m.userRole, displayName: m.displayName, avatarUrl: m.avatarUrl };
        return {
          userId: m.userId,
          displayName: shownName(aliases, who, actor.role),
          avatarUrl: shownAvatar(aliases, who, actor.role),
          role: m.role === "admin" ? ("admin" as const) : ("member" as const),
        };
      })
      // admins first
      .sort((a, b) => (a.role === b.role ? 0 : a.role === "admin" ? -1 : 1));

    const rows = await db
      .selectFrom("groupMessages")
      .select([...GROUP_MESSAGE_COLUMNS])
      .where("groupId", "=", input.groupId)
      .orderBy("id", "desc")
      .limit(200)
      .execute();
    const messages = await toGroupMessages(rows.reverse());
    // only group admins see (and can share) the join link
    return { group: { id: group.id, name: group.name, createdBy: group.createdBy }, myRole: role, members, messages, inviteCode: role === "admin" ? group.inviteCode : null } satisfies OutputType;
  });
}
