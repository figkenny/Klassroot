// Direct chat between two members: messages, photos and videos, edits, reactions, read marks, reports.
// messages/{id}: numeric id from counter "messages"; `pair` ("minId_maxId") finds a conversation, `participants` finds a person's chats.
// Reactions live on the message as a small list (one per person), so loading a chat needs no extra reads.
import { ADMIN_PUBLIC_NAME } from "../helpers/publicName";
import { HttpError } from "../helpers/HttpError";
import type { ChatInboxEvent, ChatMessage } from "../helpers/chatTypes";
import { getAliases, getUsers, shownAvatar, shownName } from "./aliases";
import { C } from "./collections";
import { iso, packCommon, pairKey, pushTo, toggleReaction, type CommonDoc, type Reaction } from "./chatCommon";
import type { Ctx } from "./context";
import { nextNumericId } from "./counters";
import { myRole } from "./groups";
import { checkMedia } from "./moderateMedia";
import { notifyAdmins } from "./notify";
import { uploadSlot } from "./storage";
import type { UserDoc } from "./auth";

type Actor = { id: number; role: string; displayName: string };
export type MessageDoc = CommonDoc & { recipientId: number; pair: string; participants: number[]; readAt: Date | null };
const EDIT_WINDOW_MS = 24 * 3600_000;
const path = (id: number) => `${C.messages}/${id}`;
const toMessage = async (ctx: Ctx, rows: MessageDoc[]): Promise<ChatMessage[]> => {
  const common = await packCommon(ctx, C.messages, rows);
  return common.map((c, i) => ({ ...c, recipientId: rows[i].recipientId }));
};
export async function loadChatMessage(ctx: Ctx, id: number): Promise<{ row: MessageDoc; message: ChatMessage } | null> {
  const d = await ctx.fs.get<MessageDoc>(path(id));
  return d ? { row: d.data, message: (await toMessage(ctx, [d.data]))[0] } : null;
}
const publishUpdate = (ctx: Ctx, m: ChatMessage) => pushTo(ctx, [m.senderId, m.recipientId], { kind: "message_update", message: m });

export async function lastSeen(ctx: Ctx, userId: number): Promise<string | null> {
  const s = await ctx.fs.query<{ lastAccessed: Date }>(C.sessions, { where: [["userId", "==", userId]], orderBy: [["lastAccessed", "desc"]], limit: 1 });
  return s[0] ? iso(s[0].data.lastAccessed) : null;
}

// ---- upload slots (the photo or video goes straight from the phone to storage) ----
export async function photoUploadSlot(ctx: Ctx, actor: { id: number }, sizeBytes: number) {
  const photoKey = `chat/${actor.id}/${crypto.randomUUID()}.jpg`;
  const res = await uploadSlot(ctx, { visibility: "private", filename: photoKey, contentType: "image/jpeg", sizeBytes });
  if (!res.ok) throw new HttpError(500, "Could not start the photo upload");
  return { presignedUrl: res.presignedUrl, headers: res.headers, photoKey };
}
const EXT = { "video/mp4": "mp4", "video/webm": "webm", "video/quicktime": "mov" } as const;
export async function videoUploadSlot(ctx: Ctx, actor: { id: number }, input: { sizeBytes: number; contentType: keyof typeof EXT }) {
  const videoKey = `chat/${actor.id}/${crypto.randomUUID()}.${EXT[input.contentType]}`;
  const res = await uploadSlot(ctx, { visibility: "private", filename: videoKey, contentType: input.contentType, sizeBytes: input.sizeBytes });
  if (!res.ok) throw new HttpError(500, "Could not start the video upload");
  return { presignedUrl: res.presignedUrl, headers: res.headers, videoKey };
}

// ---- sending ----
export async function sendMessage(ctx: Ctx, actor: Actor, input: { toUserId: number; body: string; photoKey?: string; videoKey?: string; scanKey?: string; replyToId?: number }) {
  if (input.toUserId === actor.id) throw new HttpError(400, "You can't message yourself");
  // Abuse prevention: no more than 12 messages in 10 seconds
  const burst = await ctx.fs.query(C.messages, { where: [["senderId", "==", actor.id], ["createdAt", ">", new Date(Date.now() - 10_000)]], limit: 12 });
  if (burst.length >= 12) throw new HttpError(429, "You're sending messages too fast. Please slow down.");
  const recipient = await ctx.fs.get<UserDoc>(`${C.users}/${input.toUserId}`);
  if (!recipient) throw new HttpError(404, "That person was not found");
  await checkMedia(ctx, actor.id, input);
  const pair = pairKey(actor.id, recipient.data.id);
  if (input.replyToId) {
    const t = await ctx.fs.get<MessageDoc>(path(input.replyToId));
    if (!t || t.data.pair !== pair) throw new HttpError(400, "The message you are replying to was not found");
  }
  const id = await ctx.fs.transaction(async (tx) => {
    const n = await nextNumericId(tx, "messages");
    tx.write({ type: "set", path: path(n), mustNotExist: true, data: { id: n, senderId: actor.id, recipientId: recipient.data.id, pair, participants: [actor.id, recipient.data.id], body: input.body, photoKey: input.photoKey ?? null, videoKey: input.videoKey ?? null, replyToId: input.replyToId ?? null, reactions: [], createdAt: new Date(), editedAt: null, deletedAt: null, readAt: null } satisfies MessageDoc });
    return n;
  });
  const found = await loadChatMessage(ctx, id);
  if (!found) throw new HttpError(500, "Could not send the message");
  // the pop-up shows who wrote; an admin's real name is never shown to a member
  const aliases = await getAliases(ctx, [actor.id]);
  const event: ChatInboxEvent = { kind: "message", message: found.message, senderName: shownName(aliases, { id: actor.id, role: actor.role, displayName: actor.displayName }, recipient.data.role) };
  await pushTo(ctx, [recipient.data.id, actor.id], event);
  return { message: found.message };
}

// ---- edit, delete, react, read ----
const ownMessage = async (ctx: Ctx, actor: Actor, id: number) => {
  const d = await ctx.fs.get<MessageDoc>(path(id));
  if (!d || d.data.senderId !== actor.id) throw new HttpError(404, "That message was not found");
  return d.data;
};
export async function editMessage(ctx: Ctx, actor: Actor, input: { messageId: number; body: string }) {
  const m = await ownMessage(ctx, actor, input.messageId);
  if (m.deletedAt) throw new HttpError(409, "That message was deleted");
  if (Date.now() - m.createdAt.getTime() > EDIT_WINDOW_MS) throw new HttpError(409, "Messages can only be edited within 24 hours");
  if (m.body !== input.body) await ctx.fs.update(path(m.id), { body: input.body, editedAt: new Date() });
  const f = (await loadChatMessage(ctx, m.id))!;
  if (m.body !== input.body) await publishUpdate(ctx, f.message);
  return { message: f.message };
}
export async function deleteMessage(ctx: Ctx, actor: Actor, messageId: number) {
  const m = await ownMessage(ctx, actor, messageId);
  if (!m.deletedAt) await ctx.fs.update(path(m.id), { deletedAt: new Date(), reactions: [] });
  const f = (await loadChatMessage(ctx, m.id))!;
  await publishUpdate(ctx, f.message);
  return { message: f.message };
}
export async function reactToMessage(ctx: Ctx, actor: Actor, input: { messageId: number; emoji: string }) {
  await ctx.fs.transaction(async (tx) => {
    const d = await tx.get<MessageDoc>(path(input.messageId));
    // only the two people in the conversation can see or react to it
    if (!d || (d.data.senderId !== actor.id && d.data.recipientId !== actor.id)) throw new HttpError(404, "That message was not found");
    if (d.data.deletedAt) throw new HttpError(409, "That message was deleted");
    tx.write({ type: "update", path: path(d.data.id), data: { reactions: toggleReaction(d.data.reactions ?? [], actor.id, input.emoji) } });
  });
  const f = (await loadChatMessage(ctx, input.messageId))!;
  await publishUpdate(ctx, f.message);
  return { message: f.message };
}
export async function markConversationRead(ctx: Ctx, actor: Actor, withUserId: number) {
  const rows = await ctx.fs.query<MessageDoc>(C.messages, { where: [["senderId", "==", withUserId], ["recipientId", "==", actor.id], ["readAt", "==", null]], limit: 400 });
  const now = new Date();
  if (rows.length) await ctx.fs.commit(rows.map((d) => ({ type: "update" as const, path: d.path, data: { readAt: now } })));
  return { ok: true as const };
}

// ---- reading ----
export async function conversation(ctx: Ctx, actor: Actor, withUserId: number) {
  if (withUserId === actor.id) throw new HttpError(400, "You can't message yourself");
  const person = await ctx.fs.get<UserDoc>(`${C.users}/${withUserId}`);
  if (!person) throw new HttpError(404, "That person was not found");
  const rows = await ctx.fs.query<MessageDoc>(C.messages, { where: [["pair", "==", pairKey(actor.id, withUserId)]], orderBy: [["id", "desc"]], limit: 200 });
  const messages = await toMessage(ctx, rows.map((d) => d.data).reverse());
  const aliases = await getAliases(ctx, [withUserId]);
  const p = person.data;
  return { person: { id: p.id, role: p.role, accountType: p.accountType, lastSeenAt: await lastSeen(ctx, p.id), displayName: shownName(aliases, p, actor.role), avatarUrl: shownAvatar(aliases, p, actor.role) }, messages };
}

const MAX_PEOPLE = 50;
export async function chatPeople(ctx: Ctx, actor: Actor, q = "") {
  const unreadRows = await ctx.fs.query<MessageDoc>(C.messages, { where: [["recipientId", "==", actor.id], ["readAt", "==", null]], limit: 1000 });
  const unreadBy = new Map<number, number>();
  for (const r of unreadRows) unreadBy.set(r.data.senderId, (unreadBy.get(r.data.senderId) ?? 0) + 1);
  const totalUnread = unreadRows.length;

  // newest messages first -> last message per conversation partner
  const recent = await ctx.fs.query<MessageDoc>(C.messages, { where: [["participants", "array-contains", actor.id]], orderBy: [["id", "desc"]], limit: 400 });
  const lastBy = new Map<number, { body: string; createdAt: string; fromMe: boolean }>();
  const order: number[] = [];
  for (const { data: m } of recent) {
    const partner = m.senderId === actor.id ? m.recipientId : m.senderId;
    if (lastBy.has(partner)) continue;
    lastBy.set(partner, { body: m.deletedAt ? "This message was deleted" : m.body || (m.videoKey ? "🎬 Video" : m.photoKey ? "📷 Photo" : ""), createdAt: iso(m.createdAt), fromMe: m.senderId === actor.id });
    order.push(partner);
  }

  let users: UserDoc[];
  if (q) {
    const needle = q.toLowerCase();
    const has = (s: string) => s.toLowerCase().includes(needle);
    const all = (await ctx.fs.query<UserDoc>(C.users, { orderBy: [["displayName", "asc"]], limit: 3000 })).map((d) => d.data).filter((u) => u.id !== actor.id);
    const aliasDocs = await ctx.fs.query<{ userId: number; alias: string }>(C.staffAliases, { limit: 500 });
    const alias = new Map(aliasDocs.map((a) => [a.data.userId ?? Number(a.id), a.data.alias]));
    users = all.filter((u) => {
      // an admin is found by the public label, never by their real name; a member with a private identity by the alias
      if (actor.role === "admin") return has(u.displayName);
      if (alias.has(u.id)) return has(alias.get(u.id)!);
      return u.role === "admin" ? has(ADMIN_PUBLIC_NAME) : has(u.displayName);
    }).slice(0, 30);
  } else {
    const ids = order.slice(0, MAX_PEOPLE);
    const partners = [...(await getUsers(ctx, ids)).values()];
    const pool = (await ctx.fs.query<UserDoc>(C.users, { orderBy: [["displayName", "asc"]], limit: MAX_PEOPLE + ids.length + 1 })).map((d) => d.data);
    const others = pool.filter((u) => u.id !== actor.id && !ids.includes(u.id)).slice(0, Math.max(MAX_PEOPLE - partners.length, 0));
    users = [...partners, ...others];
  }

  const aliases = await getAliases(ctx, users.map((u) => u.id));
  // "last seen" for everyone in ONE query (newest sessions first) instead of one query per person: the Cloudflare Free plan allows only 50 database calls per visit
  const seen = new Map<number, string | null>();
  const wanted = new Set(users.map((u) => u.id));
  for (const s of await ctx.fs.query<{ userId: number; lastAccessed: Date }>(C.sessions, { orderBy: [["lastAccessed", "desc"]], limit: 600 })) {
    if (wanted.has(s.data.userId) && !seen.has(s.data.userId)) seen.set(s.data.userId, iso(s.data.lastAccessed));
  }
  const people = users.map((u) => ({ id: u.id, displayName: shownName(aliases, u, actor.role), role: u.role, accountType: u.accountType, avatarUrl: shownAvatar(aliases, u, actor.role), lastMessage: lastBy.get(u.id) ?? null, unread: unreadBy.get(u.id) ?? 0, lastSeenAt: seen.get(u.id) ?? null }));
  // people you've talked to first (newest conversation on top), then everyone else by name
  people.sort((a, b) => (a.lastMessage && b.lastMessage ? b.lastMessage.createdAt.localeCompare(a.lastMessage.createdAt) : a.lastMessage ? -1 : b.lastMessage ? 1 : a.displayName.localeCompare(b.displayName)));
  const count = await ctx.fs.aggregate(C.users, {}, [{ alias: "n", count: true }]);
  return { people, totalUnread, totalMembers: Math.max(count.n - 1, people.length) };
}

// ---- reporting (a direct message or a group message) ----
export async function reportMessage(ctx: Ctx, actor: Actor, input: { kind: "message" | "group_message"; messageId: number; reason: string }) {
  if (input.kind === "message") {
    const m = await ctx.fs.get<MessageDoc>(path(input.messageId));
    if (!m || (m.data.senderId !== actor.id && m.data.recipientId !== actor.id)) throw new HttpError(404, "That message was not found");
    if (m.data.senderId === actor.id) throw new HttpError(400, "You can't report your own message");
  } else {
    const m = await ctx.fs.get<{ groupId: number; senderId: number }>(`${C.groupMessages}/${input.messageId}`);
    if (!m || !(await myRole(ctx, m.data.groupId, actor.id))) throw new HttpError(404, "That message was not found");
    if (m.data.senderId === actor.id) throw new HttpError(400, "You can't report your own message");
  }
  const id = await ctx.fs.transaction(async (tx) => {
    const key = `${actor.id}_${input.kind}_${input.messageId}`;
    if (await tx.get(`${C.chatReports}/${key}`)) return null;
    const n = await nextNumericId(tx, "chatReports");
    tx.write({ type: "set", path: `${C.chatReports}/${key}`, data: { id: n, reporterId: actor.id, kind: input.kind, messageId: input.messageId, reason: input.reason, status: "open", createdAt: new Date(), resolvedAt: null, resolvedBy: null } });
    return n;
  });
  if (id) await notifyAdmins(ctx, { type: "chat_report", title: "A chat message was reported", body: input.reason || "Tap to review.", link: "/admin" });
  return { ok: true as const };
}
export type { Reaction };
