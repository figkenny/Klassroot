import { HttpError } from "../helpers/HttpError";
import { C } from "./collections";
import type { Ctx } from "./context";
import { settleWithdrawal } from "./withdrawals";

export type FinanceRole = "head" | "member";
export async function getFinanceRole(ctx: Ctx, userId: number): Promise<FinanceRole | null> {
  const r = await ctx.fs.get<{ role: string }>(`${C.financeTeam}/${userId}`);
  return r ? (r.data.role === "head" ? "head" : "member") : null;
}
// Admins can do everything finance can. The head can pay; members can view, export and handle payment complaints.
export async function requireFinance(ctx: Ctx, actor: { id: number; role: string }, opts?: { pay?: boolean }) {
  const isAdmin = actor.role === "admin";
  const role = await getFinanceRole(ctx, actor.id);
  const access = { isAdmin, role, isStaff: isAdmin || role !== null, canPay: isAdmin || role === "head" };
  if (!access.isStaff) throw new HttpError(403, "This area is for the Finance Department.");
  if (opts?.pay && !access.canPay) throw new HttpError(403, "Only the Head of Finance can pay or reject withdrawals.");
  return access;
}

// The Head of Finance (or an admin) marks a batch of withdrawals as paid, or rejects and refunds them.
export async function payWithdrawals(ctx: Ctx, actor: { id: number; role: string }, input: { ids: number[]; approve: boolean }) {
  await requireFinance(ctx, actor, { pay: true });
  const ids = Array.from(new Set(input.ids));
  let done = 0;
  for (const id of ids) if (await settleWithdrawal(ctx, actor.id, id, input.approve)) done++;
  return { done, skipped: ids.length - done };
}
