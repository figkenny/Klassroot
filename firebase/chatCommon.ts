// What direct chats and group chats share: reactions, quoted replies, signed photo links, live pushes.
import type { ChatInboxEvent, ReplyRef } from "../helpers/chatTypes";
import { replyPreview } from "../helpers/chatTypes";
import { getAliases, getUsers, shownName } from "./aliases";
import type { Ctx } from "./context";
import { channels, publish } from "./realtime";
import { signedPrivateUrl } from "./storage";

export type Reaction = { userId: number; emoji: string; at: Date };
export type CommonDoc = { id: number; senderId: number; body: string; photoKey: string | null; videoKey: string | null; replyToId: number | null; reactions: Reaction[]; createdAt: Date; editedAt: Date | null; deletedAt: Date | null };

export const iso = (d: Date) => new Date(d).toISOString();
export const pairKey = (a: number, b: number) => `${Math.min(a, b)}_${Math.max(a, b)}`;
export const lastPreview = (body: string, photoKey: string | null, videoKey: string | null) => body || (videoKey ? "🎬 Video" : photoKey ? "📷 Photo" : "");

// One reaction per person: the same emoji again removes it, a different one replaces it.
export function toggleReaction(list: Reaction[], userId: number, emoji: string): Reaction[] {
  const mine = list.find((r) => r.userId === userId);
  const rest = list.filter((r) => r.userId !== userId);
  return mine?.emoji === emoji ? rest : [...rest, { userId, emoji, at: new Date() }];
}
const groupReactions = (list: Reaction[]) => {
  const out: { emoji: string; userIds: number[] }[] = [];
  for (const r of [...list].sort((a, b) => a.at.getTime() - b.at.getTime())) {
    const f = out.find((x) => x.emoji === r.emoji);
    if (f) f.userIds.push(r.userId);
    else out.push({ emoji: r.emoji, userIds: [r.userId] });
  }
  return out;
};

// The common part of a message as the app shows it (a deleted message is emptied).
export async function packCommon(ctx: Ctx, collection: string, rows: CommonDoc[]) {
  const targets = new Map<number, CommonDoc>();
  const replyIds = Array.from(new Set(rows.map((r) => r.replyToId).filter((x): x is number => !!x)));
  if (replyIds.length) {
    const found = await ctx.fs.getMany<CommonDoc>(replyIds.map((rid) => `${collection}/${rid}`));
    for (const rid of replyIds) { const t = found.get(`${collection}/${rid}`); if (t) targets.set(rid, t.data); }
  }
  const uids = Array.from(new Set([...targets.values()].map((t) => t.senderId)));
  const users = await getUsers(ctx, uids);
  const aliases = await getAliases(ctx, uids);
  const url = (key: string | null) => (key ? signedPrivateUrl(ctx, key, 86400) : Promise.resolve(null));
  return Promise.all(rows.map(async (m) => {
    const deleted = m.deletedAt !== null;
    const t = m.replyToId ? targets.get(m.replyToId) : undefined;
    const replyTo: ReplyRef | null = !deleted && t
      ? { id: t.id, senderId: t.senderId, senderName: users.has(t.senderId) ? shownName(aliases, users.get(t.senderId)!, "user") : "Member", preview: t.deletedAt ? "This message was deleted" : replyPreview(t.body, !!t.photoKey, !!t.videoKey), gone: t.deletedAt !== null }
      : null;
    return {
      id: m.id, senderId: m.senderId, body: deleted ? "" : m.body,
      photoUrl: deleted ? null : await url(m.photoKey), videoUrl: deleted ? null : await url(m.videoKey),
      createdAt: iso(m.createdAt), editedAt: m.editedAt && !deleted ? iso(m.editedAt) : null, deleted,
      reactions: deleted ? [] : groupReactions(m.reactions ?? []), replyTo,
    };
  }));
}

// Push to people's private channels. A failed push is never fatal: the message is saved and shows up on the next load.
export async function pushTo(ctx: Ctx, userIds: number[], event: ChatInboxEvent): Promise<void> {
  await Promise.all(Array.from(new Set(userIds)).map((id) => publish(ctx, channels.user(id), event).catch((e) => console.error("chat publish failed", e))));
}
