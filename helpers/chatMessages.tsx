import { publish } from "@floot/realtime";
import { db } from "./db";
import { getChatPhotoUrl } from "./getChatPhotoUrl";
import { channels } from "./realtimeChannels";
import { getAliases, shownName } from "./aliases";
import { replyPreview, type ChatInboxEvent, type ChatMessage, type ChatReaction, type ReplyRef } from "./chatTypes";

// Backend only. Builds the shape the app shows for chat messages, with edits, deletes and reactions.
type Row = { id: number; senderId: number; recipientId: number; body: string; photoKey: string | null; videoKey: string | null; createdAt: Date | string; editedAt: Date | string | null; deletedAt: Date | string | null };

export async function reactionsFor(messageIds: number[]): Promise<Map<number, ChatReaction[]>> {
  const out = new Map<number, ChatReaction[]>();
  if (!messageIds.length) return out;
  const rows = await db.selectFrom("messageReactions").select(["messageId", "userId", "emoji"]).where("messageId", "in", messageIds).orderBy("createdAt").execute();
  for (const r of rows) {
    const list = out.get(r.messageId) ?? [];
    const found = list.find((x) => x.emoji === r.emoji);
    if (found) found.userIds.push(r.userId);
    else list.push({ emoji: r.emoji, userIds: [r.userId] });
    out.set(r.messageId, list);
  }
  return out;
}

// The quoted message for each reply (looked up separately so every query that lists messages stays unchanged)
async function repliesFor(messageIds: number[]): Promise<Map<number, ReplyRef>> {
  const out = new Map<number, ReplyRef>();
  if (!messageIds.length) return out;
  const links = await db.selectFrom("messages").select(["id", "replyToId"]).where("id", "in", messageIds).where("replyToId", "is not", null).execute();
  const targetIds = Array.from(new Set(links.map((l) => l.replyToId as number)));
  if (!targetIds.length) return out;
  const targets = await db.selectFrom("messages").select(["id", "senderId", "body", "photoKey", "videoKey", "deletedAt"]).where("id", "in", targetIds).execute();
  const users = await db.selectFrom("users").select(["id", "displayName", "role"]).where("id", "in", Array.from(new Set(targets.map((t) => t.senderId)))).execute();
  const aliases = await getAliases(users.map((u) => u.id));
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

export async function toChatMessages(rows: Row[]): Promise<ChatMessage[]> {
  const reactions = await reactionsFor(rows.map((m) => m.id));
  const replies = await repliesFor(rows.map((m) => m.id));
  return Promise.all(
    rows.map(async (m) => {
      const deleted = m.deletedAt !== null;
      return {
        id: m.id,
        senderId: m.senderId,
        recipientId: m.recipientId,
        body: deleted ? "" : m.body,
        photoUrl: deleted ? null : await getChatPhotoUrl(m.photoKey),
        videoUrl: deleted ? null : await getChatPhotoUrl(m.videoKey),
        createdAt: new Date(m.createdAt).toISOString(),
        editedAt: m.editedAt && !deleted ? new Date(m.editedAt).toISOString() : null,
        deleted,
        reactions: deleted ? [] : reactions.get(m.id) ?? [],
        replyTo: deleted ? null : replies.get(m.id) ?? null,
      } satisfies ChatMessage;
    })
  );
}

export async function loadChatMessage(id: number): Promise<{ row: Row; message: ChatMessage } | null> {
  const row = await db
    .selectFrom("messages")
    .select(["id", "senderId", "recipientId", "body", "photoKey", "videoKey", "createdAt", "editedAt", "deletedAt"])
    .where("id", "=", id)
    .executeTakeFirst();
  if (!row) return null;
  const [message] = await toChatMessages([row]);
  return { row, message };
}

// Tell both people (every open tab) that a message changed.
export async function publishMessageUpdate(message: ChatMessage): Promise<void> {
  const event: ChatInboxEvent = { kind: "message_update", message };
  const results = await Promise.all([
    publish(channels.user(String(message.senderId)), event),
    publish(channels.user(String(message.recipientId)), event),
  ]);
  for (const r of results) if (!r.ok) console.error("chat update publish failed", r.error);
}
