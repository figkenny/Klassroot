// Chat groups. chatGroups/{id} holds the name, invite code, member count and the last message (for the list);
// chatGroupMembers/{groupId}_{userId} holds who is in it; groupMessages/{id} are the messages (reactions live on each message).
import { HttpError } from "../helpers/HttpError";
import { credibilityLevel } from "../helpers/kpRules";
import { GROUP_MAX_MEMBERS, GROUP_MAX_PER_CREATOR, type GroupMember, type GroupMessage, type GroupRole, type GroupSummary } from "../helpers/groupTypes";
import { getAliases, getUsers, shownAvatar, shownName } from "./aliases";
import { iso, lastPreview, packCommon, pushTo, toggleReaction, type CommonDoc } from "./chatCommon";
import { C } from "./collections";
import type { Ctx } from "./context";
import { nextNumericId } from "./counters";
import { checkMedia } from "./moderateMedia";
import { credibilityOf } from "./profile";

type Actor = { id: number; role: string };
type GroupDoc = { id: number; name: string; createdBy: number; inviteCode: string | null; createdAt: Date; memberCount: number; lastMessage: { id: number; body: string; senderId: number; createdAt: Date; deleted: boolean } | null };
type MemberDoc = { groupId: number; userId: number; role: string; addedBy: number | null; joinedAt: Date };
type GMessageDoc = CommonDoc & { groupId: number };
const EDIT_WINDOW_MS = 24 * 3600_000;
const gPath = (id: number) => `${C.chatGroups}/${id}`;
const mPath = (g: number, u: number) => `${C.chatGroupMembers}/${g}_${u}`;
const msgPath = (id: number) => `${C.groupMessages}/${id}`;

// Only members with Gold credibility (and the Klassroot admin) can start a group.
export async function canCreateGroups(ctx: Ctx, user: Actor): Promise<{ allowed: boolean; score: number }> {
  const score = await credibilityOf(ctx, user.id);
  return { allowed: user.role === "admin" || credibilityLevel(score).name === "Gold", score };
}
export async function myRole(ctx: Ctx, groupId: number, userId: number): Promise<GroupRole | null> {
  const r = await ctx.fs.get<MemberDoc>(mPath(groupId, userId));
  return r ? (r.data.role === "admin" ? "admin" : "member") : null;
}
export async function requireMember(ctx: Ctx, groupId: number, userId: number): Promise<GroupRole> {
  const role = await myRole(ctx, groupId, userId);
  if (!role) throw new HttpError(404, "That group was not found");
  return role;
}
export async function requireAdmin(ctx: Ctx, groupId: number, userId: number): Promise<void> {
  if ((await requireMember(ctx, groupId, userId)) !== "admin") throw new HttpError(403, "Only group admins can do that");
}
const memberDocs = (ctx: Ctx, groupId: number) => ctx.fs.query<MemberDoc>(C.chatGroupMembers, { where: [["groupId", "==", groupId]], orderBy: [["joinedAt", "asc"]], limit: 500 });
const memberIds = async (ctx: Ctx, groupId: number) => (await memberDocs(ctx, groupId)).map((d) => d.data.userId);

async function toGroupMessages(ctx: Ctx, rows: GMessageDoc[]): Promise<GroupMessage[]> {
  const common = await packCommon(ctx, C.groupMessages, rows);
  const ids = Array.from(new Set(rows.map((r) => r.senderId)));
  const users = await getUsers(ctx, ids);
  const aliases = await getAliases(ctx, ids);
  return common.map((c, i) => ({ ...c, groupId: rows[i].groupId, senderName: users.has(rows[i].senderId) ? shownName(aliases, users.get(rows[i].senderId)!, "user") : "Member" }));
}
const loadGroupMessage = async (ctx: Ctx, id: number) => {
  const d = await ctx.fs.get<GMessageDoc>(msgPath(id));
  return d ? { row: d.data, message: (await toGroupMessages(ctx, [d.data]))[0] } : null;
};
async function publishGroupMessage(ctx: Ctx, groupId: number, message: GroupMessage) {
  const g = await ctx.fs.get<GroupDoc>(gPath(groupId));
  await pushTo(ctx, await memberIds(ctx, groupId), { kind: "group_message", groupId, message, groupName: g?.data.name ?? "Group" });
}
// Members changed or the group was renamed: everyone involved (including someone just removed) reloads it.
const publishGroupUpdate = async (ctx: Ctx, groupId: number, extra: number[] = []) =>
  pushTo(ctx, [...(await memberIds(ctx, groupId)), ...extra], { kind: "group_update", groupId });

// ---- create, list, detail ----
export async function createGroup(ctx: Ctx, actor: Actor, input: { name: string; memberIds: number[] }) {
  if (!(await canCreateGroups(ctx, actor)).allowed) throw new HttpError(403, "You need Gold credibility to create a group.");
  const made = await ctx.fs.aggregate(C.chatGroups, { where: [["createdBy", "==", actor.id]] }, [{ alias: "n", count: true }]);
  if (made.n >= GROUP_MAX_PER_CREATOR) throw new HttpError(409, `You can create up to ${GROUP_MAX_PER_CREATOR} groups.`);
  const found = [...(await getUsers(ctx, Array.from(new Set(input.memberIds.filter((x) => x !== actor.id))))).keys()];
  const groupId = await ctx.fs.transaction(async (tx) => {
    const id = await nextNumericId(tx, "chatGroups");
    const now = new Date();
    tx.write({ type: "set", path: gPath(id), mustNotExist: true, data: { id, name: input.name, createdBy: actor.id, inviteCode: null, createdAt: now, memberCount: 1 + found.length, lastMessage: null } satisfies GroupDoc });
    tx.write({ type: "set", path: mPath(id, actor.id), data: { groupId: id, userId: actor.id, role: "admin", addedBy: actor.id, joinedAt: now } satisfies MemberDoc });
    for (const u of found) tx.write({ type: "set", path: mPath(id, u), data: { groupId: id, userId: u, role: "member", addedBy: actor.id, joinedAt: new Date(now.getTime() + 1) } satisfies MemberDoc });
    return id;
  });
  await publishGroupUpdate(ctx, groupId);
  return { groupId };
}

export async function listGroups(ctx: Ctx, actor: Actor) {
  const mine = await ctx.fs.query<MemberDoc>(C.chatGroupMembers, { where: [["userId", "==", actor.id]], limit: 300 });
  const found = await ctx.fs.getMany<GroupDoc>(mine.map((m) => gPath(m.data.groupId)));
  const groups = mine.map((m) => ({ g: found.get(gPath(m.data.groupId)) ?? null, role: m.data.role })).filter((x) => x.g);
  const senderIds = groups.map((x) => x.g!.data.lastMessage?.senderId).filter((x): x is number => !!x);
  const users = await getUsers(ctx, senderIds);
  const aliases = await getAliases(ctx, senderIds);
  const rows = groups.map(({ g, role }) => ({ d: g!.data, role })).sort((a, b) => (b.d.lastMessage?.createdAt ?? b.d.createdAt).getTime() - (a.d.lastMessage?.createdAt ?? a.d.createdAt).getTime());
  const out: GroupSummary[] = rows.map(({ d, role }) => ({
    id: d.id, name: d.name, memberCount: d.memberCount, myRole: role === "admin" ? "admin" : "member",
    lastMessage: d.lastMessage ? { body: d.lastMessage.deleted ? "This message was deleted" : d.lastMessage.body, senderName: d.lastMessage.senderId === actor.id ? "You" : users.has(d.lastMessage.senderId) ? shownName(aliases, users.get(d.lastMessage.senderId)!, "user") : "Member", createdAt: iso(d.lastMessage.createdAt) } : null,
  }));
  const can = await canCreateGroups(ctx, actor);
  return { groups: out, canCreate: can.allowed, credibilityScore: can.score };
}

export async function groupDetail(ctx: Ctx, actor: Actor, groupId: number) {
  const role = await requireMember(ctx, groupId, actor.id);
  const g = await ctx.fs.get<GroupDoc>(gPath(groupId));
  if (!g) throw new HttpError(404, "That group was not found");
  const rows = await memberDocs(ctx, groupId);
  const users = await getUsers(ctx, rows.map((r) => r.data.userId));
  const aliases = await getAliases(ctx, rows.map((r) => r.data.userId));
  const members: GroupMember[] = rows.filter((r) => users.has(r.data.userId)).map((r) => {
    const u = users.get(r.data.userId)!;
    return { userId: u.id, displayName: shownName(aliases, u, actor.role), avatarUrl: shownAvatar(aliases, u, actor.role), role: r.data.role === "admin" ? ("admin" as const) : ("member" as const) };
  }).sort((a, b) => (a.role === b.role ? 0 : a.role === "admin" ? -1 : 1)); // admins first
  const msgs = await ctx.fs.query<GMessageDoc>(C.groupMessages, { where: [["groupId", "==", groupId]], orderBy: [["id", "desc"]], limit: 200 });
  const messages = await toGroupMessages(ctx, msgs.map((d) => d.data).reverse());
  // only group admins see (and can share) the join link
  return { group: { id: g.data.id, name: g.data.name, createdBy: g.data.createdBy }, myRole: role, members, messages, inviteCode: role === "admin" ? g.data.inviteCode : null };
}

// ---- join links ----
const byCode = async (ctx: Ctx, code: string) => (await ctx.fs.query<GroupDoc>(C.chatGroups, { where: [["inviteCode", "==", code]], limit: 1 }))[0]?.data;
export async function joinPreview(ctx: Ctx, code: string) {
  const g = await byCode(ctx, code);
  if (!g) return null;
  return { name: g.name, memberCount: g.memberCount, full: g.memberCount >= GROUP_MAX_MEMBERS };
}
export async function joinGroup(ctx: Ctx, actor: Actor, code: string) {
  if (actor.role === "admin") throw new HttpError(403, "Admin accounts can't join groups.");
  const g = await byCode(ctx, code);
  if (!g) throw new HttpError(404, "This group link is no longer valid.");
  const already = await ctx.fs.transaction(async (tx) => {
    if (await tx.get(mPath(g.id, actor.id))) return true;
    const cur = await tx.get<GroupDoc>(gPath(g.id));
    if (!cur || cur.data.inviteCode !== code) throw new HttpError(404, "This group link is no longer valid.");
    if (cur.data.memberCount >= GROUP_MAX_MEMBERS) throw new HttpError(409, `This group is full (${GROUP_MAX_MEMBERS} members).`);
    tx.write({ type: "set", path: mPath(g.id, actor.id), data: { groupId: g.id, userId: actor.id, role: "member", addedBy: null, joinedAt: new Date() } satisfies MemberDoc });
    tx.write({ type: "update", path: gPath(g.id), data: { memberCount: cur.data.memberCount + 1 } });
    return false;
  });
  if (!already) await publishGroupUpdate(ctx, g.id);
  return { groupId: g.id, alreadyMember: already };
}
export async function groupLink(ctx: Ctx, actor: Actor, input: { groupId: number; action: "create" | "reset" | "disable" }) {
  await requireAdmin(ctx, input.groupId, actor.id);
  const g = await ctx.fs.get<GroupDoc>(gPath(input.groupId));
  if (!g) throw new HttpError(404, "That group was not found");
  if (input.action === "disable") { await ctx.fs.update(gPath(g.data.id), { inviteCode: null }); return { code: null }; }
  // "create" keeps the link people already have; "reset" replaces it (the old link stops working)
  if (input.action === "create" && g.data.inviteCode) return { code: g.data.inviteCode };
  const code = crypto.randomUUID().replace(/-/g, "").slice(0, 14);
  await ctx.fs.update(gPath(g.data.id), { inviteCode: code });
  return { code };
}

// ---- members ----
export async function groupMembersAction(ctx: Ctx, actor: Actor, input: { groupId: number; action: "add" | "remove" | "make_admin" | "remove_admin" | "rename" | "leave"; userIds?: number[]; userId?: number; name?: string }) {
  const { groupId } = input;
  const g = await ctx.fs.get<GroupDoc>(gPath(groupId));
  if (!g) throw new HttpError(404, "That group was not found");
  await requireMember(ctx, groupId, actor.id);
  const target = input.userId;
  const need = async () => {
    await requireAdmin(ctx, groupId, actor.id);
    if (!target || !(await ctx.fs.get(mPath(groupId, target)))) throw new HttpError(404, "That person is not in the group");
    return target;
  };
  let extra: number[] = [];
  let emptied = false;
  switch (input.action) {
    case "add": {
      await requireAdmin(ctx, groupId, actor.id);
      const ids = Array.from(new Set(input.userIds ?? [])).filter((x) => x !== actor.id);
      if (!ids.length) throw new HttpError(400, "Choose who to add");
      const real = [...(await getUsers(ctx, ids)).keys()];
      await ctx.fs.transaction(async (tx) => {
        const have = new Set((await tx.query<MemberDoc>(C.chatGroupMembers, { where: [["groupId", "==", groupId]], limit: 500 })).map((d) => d.data.userId));
        const fresh = real.filter((x) => !have.has(x));
        if (have.size + fresh.length > GROUP_MAX_MEMBERS) throw new HttpError(409, `A group can have up to ${GROUP_MAX_MEMBERS} members.`);
        for (const u of fresh) tx.write({ type: "set", path: mPath(groupId, u), data: { groupId, userId: u, role: "member", addedBy: actor.id, joinedAt: new Date() } satisfies MemberDoc });
        tx.write({ type: "update", path: gPath(groupId), data: { memberCount: have.size + fresh.length } });
      });
      break;
    }
    case "remove": {
      const t = await need();
      if (t === g.data.createdBy) throw new HttpError(403, "The person who created the group can't be removed.");
      if (t === actor.id) throw new HttpError(400, "Use Leave group to leave.");
      await ctx.fs.transaction(async (tx) => {
        const cur = await tx.get<GroupDoc>(gPath(groupId));
        tx.write({ type: "delete", path: mPath(groupId, t) }, { type: "update", path: gPath(groupId), data: { memberCount: Math.max((cur?.data.memberCount ?? 1) - 1, 0) } });
      });
      extra = [t];
      break;
    }
    case "make_admin": { const t = await need(); await ctx.fs.update(mPath(groupId, t), { role: "admin" }); break; }
    case "remove_admin": {
      const t = await need();
      if (t === g.data.createdBy) throw new HttpError(403, "The person who created the group stays an admin.");
      await ctx.fs.update(mPath(groupId, t), { role: "member" });
      break;
    }
    case "rename":
      await requireAdmin(ctx, groupId, actor.id);
      if (!input.name) throw new HttpError(400, "Give the group a name");
      await ctx.fs.update(gPath(groupId), { name: input.name });
      break;
    case "leave":
      emptied = await ctx.fs.transaction(async (tx) => {
        const all = await tx.query<MemberDoc>(C.chatGroupMembers, { where: [["groupId", "==", groupId]], orderBy: [["joinedAt", "asc"]], limit: 500 });
        const left = all.filter((d) => d.data.userId !== actor.id);
        tx.write({ type: "delete", path: mPath(groupId, actor.id) });
        if (!left.length) { tx.write({ type: "delete", path: gPath(groupId) }); return true; }
        // never leave a group without an admin: the longest-standing member takes over
        if (!left.some((d) => d.data.role === "admin")) tx.write({ type: "update", path: left[0].path, data: { role: "admin" } });
        tx.write({ type: "update", path: gPath(groupId), data: { memberCount: left.length } });
        return false;
      });
      extra = [actor.id];
      break;
  }
  if (emptied) {
    const old = await ctx.fs.query(C.groupMessages, { where: [["groupId", "==", groupId]], limit: 400 });
    if (old.length) await ctx.fs.commit(old.map((d) => ({ type: "delete" as const, path: d.path })));
  } else await publishGroupUpdate(ctx, groupId, extra);
  return { ok: true as const };
}

// ---- messages ----
const withLast = (m: { id: number; body: string; photoKey: string | null; videoKey: string | null; senderId: number; createdAt: Date }): GroupDoc["lastMessage"] =>
  ({ id: m.id, body: lastPreview(m.body, m.photoKey, m.videoKey), senderId: m.senderId, createdAt: m.createdAt, deleted: false });

export async function sendGroupMessage(ctx: Ctx, actor: Actor, input: { groupId: number; body: string; photoKey?: string; videoKey?: string; scanKey?: string; replyToId?: number }) {
  await requireMember(ctx, input.groupId, actor.id);
  const burst = await ctx.fs.query(C.groupMessages, { where: [["senderId", "==", actor.id], ["createdAt", ">", new Date(Date.now() - 10_000)]], limit: 12 });
  if (burst.length >= 12) throw new HttpError(429, "You're sending messages too fast. Please slow down.");
  await checkMedia(ctx, actor.id, input);
  if (input.replyToId) {
    const t = await ctx.fs.get<GMessageDoc>(msgPath(input.replyToId));
    if (!t || t.data.groupId !== input.groupId) throw new HttpError(400, "The message you are replying to was not found");
  }
  const id = await ctx.fs.transaction(async (tx) => {
    const g = await tx.get<GroupDoc>(gPath(input.groupId));
    if (!g) throw new HttpError(404, "That group was not found");
    const n = await nextNumericId(tx, "groupMessages");
    const doc: GMessageDoc = { id: n, groupId: input.groupId, senderId: actor.id, body: input.body, photoKey: input.photoKey ?? null, videoKey: input.videoKey ?? null, replyToId: input.replyToId ?? null, reactions: [], createdAt: new Date(), editedAt: null, deletedAt: null };
    tx.write({ type: "set", path: msgPath(n), mustNotExist: true, data: doc });
    tx.write({ type: "update", path: gPath(input.groupId), data: { lastMessage: withLast(doc) } });
    return n;
  });
  const f = await loadGroupMessage(ctx, id);
  if (!f) throw new HttpError(500, "Could not send the message");
  await publishGroupMessage(ctx, input.groupId, f.message);
  return { message: f.message };
}

export async function editOrDeleteGroupMessage(ctx: Ctx, actor: Actor, input: { messageId: number; action: "edit" | "delete"; body?: string }) {
  const found = await ctx.fs.get<GMessageDoc>(msgPath(input.messageId));
  if (!found) throw new HttpError(404, "That message was not found");
  const row = found.data;
  const role = await requireMember(ctx, row.groupId, actor.id);
  const mine = row.senderId === actor.id;
  if (row.deletedAt) throw new HttpError(409, "That message was deleted");
  if (input.action === "edit") {
    if (!mine) throw new HttpError(403, "You can only edit your own messages");
    if (!input.body) throw new HttpError(400, "A message can't be empty");
    if (Date.now() - row.createdAt.getTime() > EDIT_WINDOW_MS) throw new HttpError(409, "Messages can only be edited within 24 hours");
  } else if (!mine && role !== "admin") throw new HttpError(403, "Only the sender or a group admin can delete this");
  await ctx.fs.transaction(async (tx) => {
    const g = await tx.get<GroupDoc>(gPath(row.groupId));
    tx.write({ type: "update", path: msgPath(row.id), data: input.action === "edit" ? { body: input.body, editedAt: new Date() } : { deletedAt: new Date(), reactions: [] } });
    if (g?.data.lastMessage?.id === row.id) {
      tx.write({ type: "update", path: gPath(row.groupId), data: { lastMessage: input.action === "edit" ? { ...g.data.lastMessage, body: lastPreview(input.body!, row.photoKey, row.videoKey) } : { ...g.data.lastMessage, deleted: true } } });
    }
  });
  const f = (await loadGroupMessage(ctx, row.id))!;
  await publishGroupMessage(ctx, row.groupId, f.message);
  return { message: f.message };
}

export async function reactToGroupMessage(ctx: Ctx, actor: Actor, input: { messageId: number; emoji: string }) {
  const found = await ctx.fs.get<GMessageDoc>(msgPath(input.messageId));
  if (!found) throw new HttpError(404, "That message was not found");
  await requireMember(ctx, found.data.groupId, actor.id);
  await ctx.fs.transaction(async (tx) => {
    const d = await tx.get<GMessageDoc>(msgPath(input.messageId));
    if (!d) throw new HttpError(404, "That message was not found");
    if (d.data.deletedAt) throw new HttpError(409, "That message was deleted");
    tx.write({ type: "update", path: msgPath(input.messageId), data: { reactions: toggleReaction(d.data.reactions ?? [], actor.id, input.emoji) } });
  });
  const f = (await loadGroupMessage(ctx, input.messageId))!;
  await publishGroupMessage(ctx, f.row.groupId, f.message);
  return { message: f.message };
}
