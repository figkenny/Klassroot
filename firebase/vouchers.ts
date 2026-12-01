import { formatNaira } from "../helpers/formatNaira";
import { MAX_BAD_TRIES_PER_HOUR, MAX_PER_DAY, MAX_VOUCHER_KOBO, MIN_VOUCHER_KOBO, expiryFrom, makeCode, normalizeCode, shownStatus, validVoucherAmount, voucherFeeKobo } from "../helpers/giftVouchers";
import { HttpError } from "../helpers/HttpError";
import { ADMIN_PUBLIC_NAME } from "../helpers/publicName";
import type { VoucherView } from "../helpers/voucherTypes";
import { MIN_CASHOUT_KOBO, VOUCHER_CASHOUT_FEE_PERCENT, cashoutFeeKobo, cashoutNetKobo } from "../helpers/walletFees";
import type { UserDoc } from "./auth";
import { C } from "./collections";
import type { Ctx } from "./context";
import { nextNumericId } from "./counters";
import { randomInt } from "./crypto";
import { InsufficientFundsError, applyLedger, readWallet, walletView } from "./money";
import { notificationWrite } from "./notify";

type VoucherDoc = { id: number; code: string; amountKobo: number; feeKobo: number; purchaserId: number | null; message: string; recipientName: string; status: string; createdAt: Date; expiresAt: Date; redeemedBy: number | null; redeemedAt: Date | null; cancelledAt: Date | null; issuedByAdmin?: boolean };
const NO_FUNDS = "Insufficient Balance, Add Funds to Your Account";
const NOT_VALID = "That voucher code isn't valid. Check it and try again.";
const iso = (d: Date | null) => (d ? d.toISOString() : null);

// Buying a gift voucher takes the money from the buyer's wallet and creates one or more codes, in ONE transaction.
export async function buyVouchers(ctx: Ctx, actor: { id: number; role: string }, input: { amountKobo: number; quantity: number; message: string; recipientName: string }) {
  if (actor.role === "admin") throw new HttpError(403, "Admin accounts can't buy vouchers. Use the Vouchers tab to create them.");
  if (!validVoucherAmount(input.amountKobo)) throw new HttpError(400, `A voucher must be between ${formatNaira(MIN_VOUCHER_KOBO)} and ${formatNaira(MAX_VOUCHER_KOBO)}.`);
  const feeEach = voucherFeeKobo(input.amountKobo);
  const total = (input.amountKobo + feeEach) * input.quantity;
  const today = await ctx.fs.aggregate(C.giftVouchers, { where: [["purchaserId", "==", actor.id], ["createdAt", ">", new Date(Date.now() - 24 * 3600_000)]] }, [{ alias: "n", count: true }]);
  if (today.n + input.quantity > MAX_PER_DAY) throw new HttpError(429, `You can buy up to ${MAX_PER_DAY} vouchers in 24 hours. Try again later.`);
  try {
    return await ctx.fs.transaction(async (tx) => {
      const now = new Date();
      const expiresAt = expiryFrom(now);
      const made: VoucherView[] = [];
      for (let i = 0; i < input.quantity; i++) {
        const code = makeCode((n) => randomInt(0, n));
        const id = await nextNumericId(tx, "giftVouchers");
        // the code IS the document ID, so two vouchers can never share a code
        tx.write({ type: "set", path: `${C.giftVouchers}/${code}`, mustNotExist: true, data: { id, code, amountKobo: input.amountKobo, feeKobo: feeEach, purchaserId: actor.id, message: input.message, recipientName: input.recipientName, status: "active", issuedByAdmin: false, createdAt: now, expiresAt, redeemedBy: null, redeemedAt: null, cancelledAt: null } satisfies VoucherDoc });
        made.push({ id, code, amountKobo: input.amountKobo, status: "active", message: input.message, recipientName: input.recipientName, createdAt: now.toISOString(), expiresAt: expiresAt.toISOString(), redeemedAt: null, redeemedByName: null });
      }
      const wallets = await applyLedger(tx, [{ userId: actor.id, kind: "voucher_purchase", amountKobo: -total, note: `Gift voucher${input.quantity > 1 ? `s x${input.quantity}` : ""} (${formatNaira(input.amountKobo)} each + ${formatNaira(feeEach)} fee)`.slice(0, 120) }]);
      return { vouchers: made, balanceKobo: wallets.get(actor.id)!.balanceKobo };
    });
  } catch (e) {
    if (e instanceof InsufficientFundsError) throw new HttpError(400, NO_FUNDS);
    throw e;
  }
}

// The buyer can take back a voucher nobody has redeemed yet. The gifting fee is not refunded.
export async function cancelVoucher(ctx: Ctx, actorId: number, id: number) {
  const found = (await ctx.fs.query<VoucherDoc>(C.giftVouchers, { where: [["id", "==", id], ["purchaserId", "==", actorId]], limit: 1 }))[0];
  if (!found) throw new HttpError(404, "Voucher not found");
  return ctx.fs.transaction(async (tx) => {
    const v = await tx.get<VoucherDoc>(found.path);
    if (!v) throw new HttpError(404, "Voucher not found");
    if (v.data.status === "redeemed") throw new HttpError(409, "Someone has already used this voucher.");
    if (v.data.status === "cancelled") throw new HttpError(409, "This voucher was already cancelled.");
    tx.write({ type: "update", path: v.path, data: { status: "cancelled", cancelledAt: new Date() } });
    await applyLedger(tx, [{ userId: actorId, kind: "voucher_refund", amountKobo: v.data.amountKobo, note: `Cancelled gift voucher ${v.data.code.slice(0, 9)}…`.slice(0, 120) }]);
    return { refundedKobo: v.data.amountKobo };
  });
}

// How much redeemed gift money a member can still cash out: what they redeemed minus what they cashed out,
// and never more than the money still locked in their balance.
export const cashableKobo = (w: Awaited<ReturnType<typeof readWallet>>): number =>
  Math.max(0, Math.min((w.voucherRedeemedKobo ?? 0) - (w.voucherCashedKobo ?? 0), walletView(w).lockedKobo));

// Unlocks gift-voucher money for withdrawal: the member gives up 30% to Klassroot, the rest becomes withdrawable.
export async function cashoutVoucherMoney(ctx: Ctx, actor: { id: number; role: string }, amountKobo: number) {
  if (actor.role === "admin") throw new HttpError(403, "Admin accounts can't use gift vouchers.");
  if (amountKobo < MIN_CASHOUT_KOBO) throw new HttpError(400, `The smallest amount you can cash out is ${formatNaira(MIN_CASHOUT_KOBO)}.`);
  const fee = cashoutFeeKobo(amountKobo);
  const net = cashoutNetKobo(amountKobo);
  await ctx.fs.transaction(async (tx) => {
    const cashable = cashableKobo(await readWallet(tx, actor.id));
    if (amountKobo > cashable) throw new HttpError(400, cashable > 0 ? `You can cash out up to ${formatNaira(cashable)} of gift money.` : "You have no gift voucher money to cash out.");
    const id = await nextNumericId(tx, "voucherCashouts");
    tx.write({ type: "set", path: `${C.voucherCashouts}/${id}`, data: { id, userId: actor.id, amountKobo, feeKobo: fee, createdAt: new Date() } });
    await applyLedger(tx, [
      { userId: actor.id, kind: "voucher_cashout", amountKobo: -amountKobo, note: `Gift money cash-out (${VOUCHER_CASHOUT_FEE_PERCENT}% fee)` },
      { userId: actor.id, kind: "voucher_cashout_net", amountKobo: net, note: "Gift money now withdrawable" },
    ]);
  });
  return { amountKobo, feeKobo: fee, netKobo: net };
}

export async function myVouchers(ctx: Ctx, userId: number) {
  const [bought, received, wallet] = await Promise.all([
    ctx.fs.query<VoucherDoc>(C.giftVouchers, { where: [["purchaserId", "==", userId]], orderBy: [["id", "desc"]], limit: 100 }),
    ctx.fs.query<VoucherDoc>(C.giftVouchers, { where: [["redeemedBy", "==", userId]], orderBy: [["redeemedAt", "desc"]], limit: 50 }),
    readWallet(ctx.fs, userId),
  ]);
  const names = new Map<number, string>();
  const nameOf = async (id: number | null) => {
    if (id === null) return null;
    if (!names.has(id)) names.set(id, (await ctx.fs.get<UserDoc>(`${C.users}/${id}`))?.data.displayName ?? "A friend");
    return names.get(id)!;
  };
  return {
    cashableKobo: cashableKobo(wallet),
    bought: await Promise.all(bought.map(async ({ data: v }) => ({ id: v.id, code: v.code, amountKobo: v.amountKobo, status: shownStatus(v), message: v.message, recipientName: v.recipientName, createdAt: v.createdAt.toISOString(), expiresAt: v.expiresAt.toISOString(), redeemedAt: iso(v.redeemedAt), redeemedByName: await nextRedeemedName(v, nameOf) }))),
    received: await Promise.all(received.map(async ({ data: v }) => ({ id: v.id, amountKobo: v.amountKobo, redeemedAt: (v.redeemedAt ?? new Date()).toISOString(), message: v.message, fromName: (await nextFromName(v, nameOf)) ?? ADMIN_PUBLIC_NAME }))),
  };
}
const nextRedeemedName = (v: VoucherDoc, nameOf: (id: number | null) => Promise<string | null>) => nameOf(v.redeemedBy);
const nextFromName = (v: VoucherDoc, nameOf: (id: number | null) => Promise<string | null>) => nameOf(v.purchaserId);

// Turning a voucher into wallet money. The voucher document is read and changed in one transaction, so a code can only ever be used once.
export async function redeemVoucher(ctx: Ctx, actor: { id: number; displayName: string; role: string }, rawCode: string) {
  if (actor.role === "admin") throw new HttpError(403, "Admin accounts can't redeem vouchers.");
  const bad = await ctx.fs.aggregate(C.voucherAttempts, { where: [["userId", "==", actor.id], ["createdAt", ">", new Date(Date.now() - 3600_000)]] }, [{ alias: "n", count: true }]);
  if (bad.n >= MAX_BAD_TRIES_PER_HOUR) throw new HttpError(429, "Too many wrong codes. Please wait an hour and try again.");
  const wrong = async () => {
    await ctx.fs.set(`${C.voucherAttempts}/${crypto.randomUUID().replace(/-/g, "")}`, { userId: actor.id, createdAt: new Date() });
    throw new HttpError(404, NOT_VALID);
  };
  const code = normalizeCode(rawCode);
  if (!code) return wrong();
  const done = await ctx.fs.transaction(async (tx) => {
    const v = await tx.get<VoucherDoc>(`${C.giftVouchers}/${code}`);
    if (!v) return null;
    if (v.data.purchaserId === actor.id) throw new HttpError(400, "You bought this voucher. Give it to someone else, or cancel it in My vouchers to get your money back.");
    const st = shownStatus(v.data);
    if (st === "redeemed") throw new HttpError(409, "This voucher has already been used.");
    if (st === "cancelled") throw new HttpError(409, "This voucher was cancelled.");
    if (st === "expired") throw new HttpError(409, `This voucher expired on ${v.data.expiresAt.toLocaleDateString("en-NG", { timeZone: "Africa/Lagos", day: "numeric", month: "long", year: "numeric" })}.`);
    tx.write({ type: "update", path: v.path, data: { status: "redeemed", redeemedBy: actor.id, redeemedAt: new Date() } });
    const wallets = await applyLedger(tx, [{ userId: actor.id, kind: "voucher_redeem", amountKobo: v.data.amountKobo, note: `Gift voucher ${v.data.code.slice(0, 9)}…`.slice(0, 120) }]);
    const fromName = v.data.purchaserId !== null ? ((await tx.get<UserDoc>(`${C.users}/${v.data.purchaserId}`))?.data.displayName ?? "A friend") : ADMIN_PUBLIC_NAME;
    tx.write(notificationWrite(actor.id, { type: "voucher", title: `${formatNaira(v.data.amountKobo)} added to your wallet`, body: `Gift voucher from ${fromName}. Spend it on classes, courses and the Quiz Arena.`, link: "/dashboard?tab=wallet" }));
    if (v.data.purchaserId !== null) tx.write(notificationWrite(v.data.purchaserId, { type: "voucher", title: "Your gift voucher was redeemed", body: `${actor.displayName} redeemed your ${formatNaira(v.data.amountKobo)} voucher.`, link: "/dashboard?tab=gifts" }));
    return { amountKobo: v.data.amountKobo, balanceKobo: wallets.get(actor.id)!.balanceKobo, fromName };
  });
  if (!done) return wrong();
  return done;
}
