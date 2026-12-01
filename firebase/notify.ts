// Notifications live at users/{uid}/notifications/{id}. (The live "push to the phone" part comes with the realtime phase.)
import { C } from "./collections";
import type { Ctx } from "./context";
import { newId } from "./money";
import type { WriteOp } from "./firestore";

export type NotificationInput = { type: string; title: string; body?: string; link?: string };

// The write that creates a notification, so it can be committed together with the money movement that caused it.
export const notificationWrite = (userId: number, n: NotificationInput, now = new Date()): WriteOp => ({
  type: "set",
  path: `${C.users}/${userId}/notifications/${newId()}`,
  // seq is the number clients use as the notification's id and for paging (newest first)
  data: { userId, seq: now.getTime() * 1000 + Math.floor(Math.random() * 1000), type: n.type, title: n.title, body: n.body ?? "", link: n.link ?? null, createdAt: now, readAt: null },
});

// Never throws: a failed notification must not break the action that caused it.
export async function notify(ctx: Ctx, userId: number, n: NotificationInput): Promise<void> {
  try {
    await ctx.fs.commit([notificationWrite(userId, n)]);
  } catch (e) {
    console.error("notify failed", e);
  }
}

export async function notifyFinanceHead(ctx: Ctx, n: NotificationInput): Promise<void> {
  try {
    const head = await ctx.fs.query<{ userId: number }>("financeTeam", { where: [["role", "==", "head"]], limit: 1 });
    if (head[0]) await notify(ctx, head[0].data.userId, n);
  } catch (e) {
    console.error("notifyFinanceHead failed", e);
  }
}

// Tells every admin (the team is small, so this is a handful of writes).
export async function notifyAdmins(ctx: Ctx, n: NotificationInput): Promise<void> {
  try {
    const admins = await ctx.fs.query<{ id: number }>(C.users, { where: [["role", "==", "admin"]], limit: 50 });
    await ctx.fs.commit(admins.map((a) => notificationWrite(a.data.id, n)));
  } catch (e) {
    console.error("notifyAdmins failed", e);
  }
}

// Tells everyone on the Finance team (except the person who caused it).
export async function notifyFinanceTeam(ctx: Ctx, n: NotificationInput, exceptUserId?: number): Promise<void> {
  try {
    const team = await ctx.fs.query<{ userId: number }>("financeTeam", { limit: 100 });
    const ids = team.map((t) => t.data.userId).filter((id) => id !== exceptUserId);
    if (ids.length) await ctx.fs.commit(ids.map((id) => notificationWrite(id, n)));
  } catch (e) {
    console.error("notifyFinanceTeam failed", e);
  }
}
