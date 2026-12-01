import { db } from "./db";
import { HttpError } from "./HttpError";
import { notify, type NotificationInput } from "./notify";
import type { Actor } from "./Actor";

// Backend only. The Finance Department: one Head of Finance plus members, all ordinary members the admin has added.
export type FinanceRole = "head" | "member";

export async function getFinanceRole(userId: number): Promise<FinanceRole | null> {
  const r = await db.selectFrom("financeTeam").select("role").where("userId", "=", userId).executeTakeFirst();
  return r ? (r.role === "head" ? "head" : "member") : null;
}

// Admins can do everything finance can. The head can pay; members can view, export and handle payment complaints.
export async function getFinanceAccess(actor: Actor) {
  const isAdmin = actor.role === "admin";
  const role = await getFinanceRole(actor.id);
  return { isAdmin, role, isStaff: isAdmin || role !== null, canPay: isAdmin || role === "head" };
}

export async function requireFinance(actor: Actor, opts?: { pay?: boolean }) {
  const a = await getFinanceAccess(actor);
  if (!a.isStaff) throw new HttpError(403, "This area is for the Finance Department.");
  if (opts?.pay && !a.canPay) throw new HttpError(403, "Only the Head of Finance can pay or reject withdrawals.");
  return a;
}

export async function notifyFinanceHead(n: NotificationInput): Promise<void> {
  const head = await db.selectFrom("financeTeam").select("userId").where("role", "=", "head").executeTakeFirst();
  if (head) await notify(head.userId, n);
}

export async function notifyFinanceTeam(n: NotificationInput, exceptUserId?: number): Promise<void> {
  const rows = await db.selectFrom("financeTeam").select("userId").execute();
  for (const r of rows) if (r.userId !== exceptUserId) await notify(r.userId, n);
}
