// Money-related endpoints: finance payouts, refunds, banks, gift vouchers, Klassroot Points locks.
import { HttpError } from "../../helpers/HttpError";
import { schema as refundDecideSchema } from "../../endpoints/admin/refund_decide_POST.schema";
import { schema as bankResolveSchema } from "../../endpoints/bank/resolve_POST.schema";
import { schema as financePaySchema } from "../../endpoints/finance/pay_POST.schema";
import { schema as kpLockSchema } from "../../endpoints/kp/lock_POST.schema";
import { schema as refundRequestSchema } from "../../endpoints/refund/request_POST.schema";
import { schema as voucherBuySchema } from "../../endpoints/voucher/buy_POST.schema";
import { schema as voucherCancelSchema } from "../../endpoints/voucher/cancel_POST.schema";
import { schema as voucherCashoutSchema } from "../../endpoints/voucher/cashout_POST.schema";
import { schema as voucherRedeemSchema } from "../../endpoints/voucher/redeem_POST.schema";
import { C } from "../collections";
import type { Ctx } from "../context";
import { nextNumericId } from "../counters";
import { listBanks, resolveAccount } from "../banks";
import { payWithdrawals } from "../finance";
import { decideRefund, myRefunds, requestRefund } from "../refunds";
import { kpAvailable } from "../rewards";
import { runEndpoint } from "../runEndpoint";
import { buyVouchers, cancelVoucher, cashoutVoucherMoney, myVouchers, redeemVoucher } from "../vouchers";

export const financePay = (r: Request, ctx: Ctx) => runEndpoint(r, ctx, { rule: "any", schema: financePaySchema }, (actor, input) => payWithdrawals(ctx, actor, input));
export const refundRequest = (r: Request, ctx: Ctx) =>
  runEndpoint(r, ctx, { rule: "any", schema: refundRequestSchema }, async (actor, input) => {
    await requestRefund(ctx, actor, input);
    return { ok: true as const };
  });
export const refundMine = (r: Request, ctx: Ctx) => runEndpoint(r, ctx, { rule: "any" }, async (actor) => ({ items: await myRefunds(ctx, actor.id) }));
export const adminRefundDecide = (r: Request, ctx: Ctx) =>
  runEndpoint(r, ctx, { rule: "admin", schema: refundDecideSchema }, async (actor, input) => {
    await decideRefund(ctx, actor.id, input);
    return { ok: true as const };
  });
export const bankList = (r: Request, ctx: Ctx) => runEndpoint(r, ctx, { rule: "any" }, () => listBanks(ctx));
export const bankResolve = (r: Request, ctx: Ctx) => runEndpoint(r, ctx, { rule: "member", schema: bankResolveSchema }, (_a, input) => resolveAccount(ctx, input));
export const voucherBuy = (r: Request, ctx: Ctx) => runEndpoint(r, ctx, { rule: "any", schema: voucherBuySchema }, (actor, input) => buyVouchers(ctx, actor, input));
export const voucherCancel = (r: Request, ctx: Ctx) => runEndpoint(r, ctx, { rule: "any", schema: voucherCancelSchema }, (actor, input) => cancelVoucher(ctx, actor.id, input.id));
export const voucherCashout = (r: Request, ctx: Ctx) => runEndpoint(r, ctx, { rule: "any", schema: voucherCashoutSchema }, (actor, input) => cashoutVoucherMoney(ctx, actor, input.amountKobo));
export const voucherMine = (r: Request, ctx: Ctx) => runEndpoint(r, ctx, { rule: "any" }, (actor) => myVouchers(ctx, actor.id));
export const voucherRedeem = (r: Request, ctx: Ctx) => runEndpoint(r, ctx, { rule: "any", schema: voucherRedeemSchema }, (actor, input) => redeemVoucher(ctx, actor, input.code));

// Lock some points for 1, 7, 30 or 90 days to share in the lock bonus. Locked points cannot be spent until the lock ends.
export const kpLock = (r: Request, ctx: Ctx) =>
  runEndpoint(r, ctx, { rule: "member", schema: kpLockSchema }, async (actor, input) => {
    if ((await kpAvailable(ctx, actor.id)) < input.amount) throw new HttpError(400, "You don't have that many free points.");
    await ctx.fs.transaction(async (tx) => {
      const id = await nextNumericId(tx, "kpLocks");
      tx.write({ type: "set", path: `${C.kpLocks}/${id}`, data: { id, userId: actor.id, amount: input.amount, periodDays: input.days, lockedAt: new Date(), unlockAt: new Date(Date.now() + input.days * 24 * 3600_000) } });
    });
    return { ok: true as const };
  });

// Reports: earnings, spending, invites.
import { incomeSummary, myReferrals, referralNetwork, spendingSummary, tutorRecruits } from "../reports";
export const incomeMine = (r: Request, ctx: Ctx) => runEndpoint(r, ctx, { rule: "member" }, (actor) => incomeSummary(ctx, actor.id));
export const incomeSpending = (r: Request, ctx: Ctx) => runEndpoint(r, ctx, { rule: "member" }, (actor) => spendingSummary(ctx, actor.id));
export const referralsMine = (r: Request, ctx: Ctx) => runEndpoint(r, ctx, { rule: "any" }, (actor) => myReferrals(ctx, actor.id));
export const referralsNetwork = (r: Request, ctx: Ctx) => runEndpoint(r, ctx, { rule: "any" }, (actor) => referralNetwork(ctx, actor));
export const referralsTutorRecruits = (r: Request, ctx: Ctx) => runEndpoint(r, ctx, { rule: "any" }, (actor) => tutorRecruits(ctx, actor.id));

// Invitations
import superjson from "superjson";
import { schema as invitePreviewSchema } from "../../endpoints/invite/preview_GET.schema";
import { schema as inviteTouchSchema } from "../../endpoints/invite/touch_POST.schema";
import { parseReferralCode } from "../../helpers/referralCode";
import type { UserDoc } from "../auth";
import { getInviteBps, loadInviteItem, myInviteEarnings, recordTouch, settleAndNotify } from "../invites";
export const inviteMine = (r: Request, ctx: Ctx) => runEndpoint(r, ctx, { rule: "any" }, (actor) => myInviteEarnings(ctx, actor.id));
export const inviteSettle = (r: Request, ctx: Ctx) => runEndpoint(r, ctx, { rule: "any" }, (actor) => settleAndNotify(ctx, actor.id));
export const inviteTouch = (r: Request, ctx: Ctx) =>
  runEndpoint(r, ctx, { rule: "any", schema: inviteTouchSchema }, async (actor, input) => {
    const t = await recordTouch(ctx, actor.id, { code: input.code, kind: input.kind, targetId: input.id });
    return { recorded: t.recorded, reason: "reason" in t ? t.reason : undefined, title: "title" in t ? t.title : undefined };
  });
// Public card shown when someone opens an invite link (no sign-in needed): title, price, organiser and the inviter's first name only.
export async function invitePreview(request: Request, ctx: Ctx): Promise<Response> {
  const reply = (data: unknown, status = 200) => new Response(superjson.stringify(data), { status });
  try {
    const input = invitePreviewSchema.parse(Object.fromEntries(new URL(request.url).searchParams));
    const item = await loadInviteItem(ctx, input.kind, input.id);
    if (!item) return reply({ error: "This invitation is no longer available." }, 404);
    const inviterId = input.ref ? parseReferralCode(input.ref) : null;
    const inviter = inviterId ? (await ctx.fs.get<UserDoc>(`users/${inviterId}`))?.data : null;
    return reply({ kind: input.kind, id: item.id, title: item.title, priceKobo: item.priceKobo, by: item.creatorName, open: item.open, inviterName: inviter ? inviter.displayName.split(" ")[0] : null, percent: (await getInviteBps(ctx)) / 100 });
  } catch {
    return reply({ error: "This invitation link isn't valid." }, 400);
  }
}
