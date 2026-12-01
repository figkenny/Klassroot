import { db } from "../../helpers/db";
import { HttpError } from "../../helpers/HttpError";
import { publishGroupUpdate, requireAdmin, requireMember } from "../../helpers/groups";
import { GROUP_MAX_MEMBERS } from "../../helpers/groupTypes";
import { runEndpoint } from "../../helpers/runEndpoint";
import { schema, type OutputType } from "./members_POST.schema";

export async function handle(request: Request) {
  return runEndpoint(request, { rule: "any", schema }, async (actor, input) => {
    const { groupId } = input;
    const group = await db.selectFrom("chatGroups").select(["id", "createdBy"]).where("id", "=", groupId).executeTakeFirst();
    if (!group) throw new HttpError(404, "That group was not found");
    await requireMember(groupId, actor.id);

    const target = input.userId;
    const targetRole = target
      ? (await db.selectFrom("chatGroupMembers").select("role").where("groupId", "=", groupId).where("userId", "=", target).executeTakeFirst())?.role ?? null
      : null;
    let extra: number[] = [];

    switch (input.action) {
      case "add": {
        await requireAdmin(groupId, actor.id);
        const ids = Array.from(new Set(input.userIds ?? [])).filter((id) => id !== actor.id);
        if (!ids.length) throw new HttpError(400, "Choose who to add");
        const have = new Set((await db.selectFrom("chatGroupMembers").select("userId").where("groupId", "=", groupId).execute()).map((r) => r.userId));
        const fresh = (await db.selectFrom("users").select("id").where("id", "in", ids).execute()).map((u) => u.id).filter((id) => !have.has(id));
        if (have.size + fresh.length > GROUP_MAX_MEMBERS) throw new HttpError(409, `A group can have up to ${GROUP_MAX_MEMBERS} members.`);
        if (fresh.length) await db.insertInto("chatGroupMembers").values(fresh.map((id) => ({ groupId, userId: id, role: "member", addedBy: actor.id }))).execute();
        break;
      }
      case "remove": {
        await requireAdmin(groupId, actor.id);
        if (!target || !targetRole) throw new HttpError(404, "That person is not in the group");
        if (target === group.createdBy) throw new HttpError(403, "The person who created the group can't be removed.");
        if (target === actor.id) throw new HttpError(400, "Use Leave group to leave.");
        await db.deleteFrom("chatGroupMembers").where("groupId", "=", groupId).where("userId", "=", target).execute();
        extra = [target];
        break;
      }
      case "make_admin": {
        await requireAdmin(groupId, actor.id);
        if (!target || !targetRole) throw new HttpError(404, "That person is not in the group");
        await db.updateTable("chatGroupMembers").set({ role: "admin" }).where("groupId", "=", groupId).where("userId", "=", target).execute();
        break;
      }
      case "remove_admin": {
        await requireAdmin(groupId, actor.id);
        if (!target || !targetRole) throw new HttpError(404, "That person is not in the group");
        if (target === group.createdBy) throw new HttpError(403, "The person who created the group stays an admin.");
        await db.updateTable("chatGroupMembers").set({ role: "member" }).where("groupId", "=", groupId).where("userId", "=", target).execute();
        break;
      }
      case "rename": {
        await requireAdmin(groupId, actor.id);
        if (!input.name) throw new HttpError(400, "Give the group a name");
        await db.updateTable("chatGroups").set({ name: input.name }).where("id", "=", groupId).execute();
        break;
      }
      case "leave": {
        await db.deleteFrom("chatGroupMembers").where("groupId", "=", groupId).where("userId", "=", actor.id).execute();
        extra = [actor.id];
        // never leave a group without an admin: the longest-standing member takes over
        const left = await db.selectFrom("chatGroupMembers").select(["userId", "role"]).where("groupId", "=", groupId).orderBy("joinedAt").execute();
        if (left.length && !left.some((m) => m.role === "admin")) {
          await db.updateTable("chatGroupMembers").set({ role: "admin" }).where("groupId", "=", groupId).where("userId", "=", left[0].userId).execute();
        }
        if (!left.length) await db.deleteFrom("chatGroups").where("id", "=", groupId).execute();
        break;
      }
    }
    await publishGroupUpdate(groupId, extra);
    return { ok: true } satisfies OutputType;
  });
}
