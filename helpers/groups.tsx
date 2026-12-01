import { publish } from "@floot/realtime";
import { db } from "./db";
import { getAliases, shownName } from "./aliases";
import { HttpError } from "./HttpError";
import { getChatPhotoUrl } from "./getChatPhotoUrl";
import { credibilityOf } from "./kpEngine";
import { credibilityLevel } from "./kpRules";
import { channels } from "./realtimeChannels";
import { replyPreview, type ChatInboxEvent } from "./chatTypes";
import type { GroupMessage, GroupRole } from "./groupTypes";

// Backend only. Shared rules for chat groups.

// Only members with Gold credibility (and the Klassroot admin) can start a group.
export async function canCreateGroups(user: { id: number; role: string }): Promise<{ allowed: boolean; score: number }> {
  const score = await credibilityOf(db, user.id);
  return { allowed: user.role === "admin" || credibilityLevel(score).name === "Gold", score };
}

export async function myRole(groupId: number, userId: number): Promise<GroupRole | null> {
  const r = await db.selectFrom("chatGroupMembers").select("role").where("groupId", "=", groupId).where("userId", "=", userId).executeTakeFirst();
  return r ? (r.role === "admin" ? "admin" : "member") : null;
}

export async function requireMember(groupId: number, userId: number): Promise<GroupRole> {
  const role = await myRole(groupId, userId);
  if (!role) throw new HttpError(404, "That group was not found");
  return role;
}

export async function requireAdmin(groupId: number, userId: number): Promise<void> {
  if ((await requireMember(groupId, userId)) !== "admin") throw new HttpError(403, "Only group admins can do that");
}

export async function memberIds(groupId: number): Promise<number[]> {
  const rows = await db.selectFrom("chatGroupMembers").select("userId").where("groupId", "=", groupId).execute();
  return rows.map((r) => r.userId);
}

type MsgRow = {
  id: number;
  groupId: number;
  senderId: number;
  body: string;
  photoKey: string | null;
  videoKey: string | null;
  createdAt: Date | string;
  editedAt: Date | string | null;
  deletedAt: Date | string | null;
};

export const GROUP_MESSAGE_COLUMNS = ["id", "groupId", "senderId", "body", "photoKey", "videoKey", "createdAt", "editedAt", "deletedAt"] as const;

async function groupReactions(messageIds: number[]): Promise<Map<number, { emoji: string; userIds: number[] }[]>> {
  const out = new Map<number, { emoji: string; userIds: number[] }[]>();
  if (!messageIds.length) return out;
  const rows = await db.selectFrom("groupMessageReactions").select(["messageId", "userId", "emoji"]).where("messageId", "in", messageIds).orderBy("createdAt").execute();
  for (const r of rows) {
    const list = out.get(r.messageId) ?? [];
    const found = list.find((x) => x.emoji === r.emoji);
    if (found) found.userIds.push(r.userId);
    else list.push({ emoji: r.emoji, userIds: [r.userId] });
    out.set(r.messageId, list);
  }
  return out;
}

async function groupReplies(messageIds: number[]): Promise<Map<number, NonNullable<GroupMessage["replyTo"]>>> {
  const out = new Map<number, NonNullable<GroupMessage["replyTo"]>>();
  if (!messageIds.length) return out;
  const links = await db.selectFrom("groupMessages").select(["id", "replyToId"]).where("id", "in", messageIds).where("replyToId", "is not", null).execute();
  const targetIds = Array.from(new Set(links.map((l) => l.replyToId as number)));
  if (!targetIds.length) return out;
  const targets = await db.selectFrom("groupMessages").select(["id", "senderId", "body", "photoKey", "videoKey", "deletedAt"]).where("id", "in", targetIds).execute();
  const uids = Array.from(new Set(targets.map((t) => t.senderId)));
  const users = uids.length ? await db.selectFrom("users").select(["id", "displayName", "role"]).where("id", "in", uids).execute() : [];
  const aliases = await getAliases(uids);
  const names = new Map(users.map((u) => [u.id, shownName(aliases, u, "user")]));
  const byId = new Map(targets.map((t) => [t.id, t]));
  for (const l of links) {
    const t = byId.get(l.replyToId as number);
    if (!t) continue;
    const gone = t.deletedAt !== null;
    out.set(l.id, { id: t.id, senderId: t.senderId, senderName: names.get(t.senderId) ?? "Member", preview: gone ? "This message was deleted" : replyPreview(t.body, !!t.photoKey, !!t.videoKey), gone });
  }
  return out;
}

export async function toGroupMessages(rows: MsgRow[]): Promise<GroupMessage[]> {
  const reactions = await groupReactions(rows.map((r) => r.id));
  const replies = await groupReplies(rows.map((r) => r.id));
  const photoUrls = await Promise.all(rows.map((r) => (r.deletedAt ? null : getChatPhotoUrl(r.photoKey))));
  const videoUrls = await Promise.all(rows.map((r) => (r.deletedAt ? null : getChatPhotoUrl(r.videoKey))));
  const ids = Array.from(new Set(rows.map((r) => r.senderId)));
  const users = ids.length ? await db.selectFrom("users").select(["id", "displayName", "role"]).where("id", "in", ids).execute() : [];
  const aliases = await getAliases(ids);
  const byId = new Map(users.map((u) => [u.id, u]));
  return rows.map((m, i) => {
    const u = byId.get(m.senderId);
    const deleted = m.deletedAt !== null;
    return {
      id: m.id,
      groupId: m.groupId,
      senderId: m.senderId,
      senderName: u ? shownName(aliases, u, "user") : "Member",
      body: deleted ? "" : m.body,
      photoUrl: photoUrls[i],
      videoUrl: videoUrls[i],
      createdAt: new Date(m.createdAt).toISOString(),
      editedAt: m.editedAt && !deleted ? new Date(m.editedAt).toISOString() : null,
      deleted,
      reactions: deleted ? [] : reactions.get(m.id) ?? [],
      replyTo: deleted ? null : replies.get(m.id) ?? null,
    };
  });
}

export async function loadGroupMessage(id: number): Promise<{ row: MsgRow; message: GroupMessage } | null> {
  const row = await db.selectFrom("groupMessages").select([...GROUP_MESSAGE_COLUMNS]).where("id", "=", id).executeTakeFirst();
  if (!row) return null;
  const [message] = await toGroupMessages([row]);
  return { row, message };
}

async function publishTo(userIds: number[], event: ChatInboxEvent): Promise<void> {
  const results = await Promise.all(userIds.map((id) => publish(channels.user(String(id)), event)));
  for (const r of results) if (!r.ok) console.error("group publish failed", r.error);
}

export async function publishGroupMessage(groupId: number, message: GroupMessage): Promise<void> {
  const g = await db.selectFrom("chatGroups").select("name").where("id", "=", groupId).executeTakeFirst();
  await publishTo(await memberIds(groupId), { kind: "group_message", groupId, message, groupName: g?.name ?? "Group" });
}

// Members changed or the group was renamed: everyone involved (including someone just removed) reloads it.
export async function publishGroupUpdate(groupId: number, extraUserIds: number[] = []): Promise<void> {
  const ids = Array.from(new Set([...(await memberIds(groupId)), ...extraUserIds]));
  await publishTo(ids, { kind: "group_update", groupId });
}
