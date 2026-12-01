// PayPal / USDT withdrawals. They are PAID BY HAND by the admin after review: this only sets the money aside and records
// exactly where and how much to send. Nothing is sent automatically.
import { USDT_NETWORKS, computeUsdPayout, isValidPaypalEmail, isValidUsdtAddress, parseFeeUsdToMicro, type AltMethod, type UsdtNetwork } from "../helpers/altPayoutRules";
import { HttpError } from "../helpers/HttpError";
import { formatNaira } from "../helpers/formatNaira";
import { rateToKoboPerUsd } from "../helpers/offerwallMath";
import { withdrawalFeeKobo, withdrawalNetKobo } from "../helpers/walletFees";
import { C } from "./collections";
import type { Ctx } from "./context";
import { nextNumericId } from "./counters";
import { InsufficientFundsError, applyLedger, readWallet, walletView } from "./money";
import { notifyFinanceHead } from "./notify";
import { assertWithdrawAllowed } from "./withdrawals";

const NEW_DESTINATION_LIMIT_KOBO = 5_000_000;
const NEW_DESTINATION_HOURS = 24;
const ALT_LABEL: Record<AltMethod, string> = { paypal: "PayPal", usdt: "USDT" };

const setting = async (ctx: Ctx, key: string) => (await ctx.fs.get<{ value: string }>(`${C.appSettings}/${key}`))?.data.value ?? null;

export async function getAltPayoutSettings(ctx: Ctx) {
  const koboPerUsd = rateToKoboPerUsd(await setting(ctx, "usd_ngn_rate"));
  const read = async (m: AltMethod) => {
    const [en, fee] = await Promise.all([setting(ctx, `payout_${m}_enabled`), setting(ctx, `payout_${m}_fee_usd`)]);
    return { enabled: en === "1", feeUsdMicro: parseFeeUsdToMicro(fee) };
  };
  const [paypal, usdt] = await Promise.all([read("paypal"), read("usdt")]);
  return { koboPerUsd, paypal, usdt };
}

// Only methods the admin has switched on, and only when the USD rate is set (we can't convert without it).
export async function payoutMethods(ctx: Ctx) {
  const s = await getAltPayoutSettings(ctx);
  const methods: { method: AltMethod; label: string; feeUsd: number; networks: UsdtNetwork[] }[] = [];
  if (s.koboPerUsd > 0) {
    if (s.paypal.enabled) methods.push({ method: "paypal", label: ALT_LABEL.paypal, feeUsd: s.paypal.feeUsdMicro / 1_000_000, networks: [] });
    if (s.usdt.enabled) methods.push({ method: "usdt", label: ALT_LABEL.usdt, feeUsd: s.usdt.feeUsdMicro / 1_000_000, networks: USDT_NETWORKS });
  }
  return { methods, nairaPerUsd: s.koboPerUsd > 0 ? s.koboPerUsd / 100 : null };
}

export async function requestAltWithdrawal(ctx: Ctx, actor: { id: number; displayName: string }, input: { method: AltMethod; amountKobo: number; destination: string; network?: UsdtNetwork }) {
  await assertWithdrawAllowed(ctx, actor.id, input.amountKobo);
  const s = await getAltPayoutSettings(ctx);
  const cfg = input.method === "paypal" ? s.paypal : s.usdt;
  if (!cfg.enabled || s.koboPerUsd <= 0) throw new HttpError(400, `${ALT_LABEL[input.method]} withdrawals aren't available right now.`);

  let destination = input.destination.trim();
  let methodLabel: string = ALT_LABEL[input.method];
  if (input.method === "paypal") {
    destination = destination.toLowerCase();
    if (!isValidPaypalEmail(destination)) throw new HttpError(400, "Enter the email address of your PayPal account.");
  } else {
    if (!input.network) throw new HttpError(400, "Choose the USDT network (TRC20 or BEP20).");
    if (!isValidUsdtAddress(input.network, destination)) throw new HttpError(400, `That doesn't look like a valid USDT ${input.network} address.`);
    methodLabel = `USDT (${input.network})`;
  }
  // the server converts Naira to USD itself, from the admin's rate. The browser's number is never used.
  const payout = computeUsdPayout({ amountKobo: withdrawalNetKobo(input.amountKobo), koboPerUsd: s.koboPerUsd, feeUsdMicro: cfg.feeUsdMicro });
  if (!payout) throw new HttpError(400, "That amount is too small after the fee. Please withdraw a larger amount.");

  const code = input.method === "paypal" ? "paypal" : `usdt-${input.network!.toLowerCase()}`;
  const accountPath = `${C.bankAccounts}/${actor.id}_${code}_${destination}`;
  try {
    await ctx.fs.transaction(async (tx) => {
      const wallet = walletView(await readWallet(tx, actor.id));
      if (input.amountKobo > wallet.balanceKobo) throw new HttpError(400, "Not enough balance");
      if (input.amountKobo > wallet.withdrawableKobo) throw new HttpError(400, "Only money you earned can be withdrawn. Deposited money stays in your balance for classes and other Klassroot payments.");
      const now = new Date();
      const account = await tx.get<{ createdAt: Date }>(accountPath);
      if (!account) tx.write({ type: "set", path: accountPath, data: { userId: actor.id, bankCode: code, bankName: methodLabel, accountNumber: destination, accountName: destination, verified: false, createdAt: now } });
      if (((now.getTime() - (account?.data.createdAt ?? now).getTime()) / 3_600_000) < NEW_DESTINATION_HOURS && input.amountKobo > NEW_DESTINATION_LIMIT_KOBO) {
        throw new HttpError(400, "For your security, withdrawals above ₦50,000 to a newly added payout destination are available 24 hours after you add it.");
      }
      const id = await nextNumericId(tx, "withdrawals");
      tx.write({ type: "set", path: `${C.withdrawals}/${id}`, mustNotExist: true, data: { id, userId: actor.id, amountKobo: input.amountKobo, feeKobo: withdrawalFeeKobo(input.amountKobo), bankName: methodLabel, accountNumber: destination, accountName: destination, method: input.method, payoutUsdMicro: String(payout.netMicro), feeUsdMicro: String(payout.feeMicro), status: "pending", createdAt: now, processedAt: null } });
      await applyLedger(tx, [{ userId: actor.id, kind: "withdrawal", amountKobo: -input.amountKobo, note: `Withdrawal request (${methodLabel})` }]);
    });
  } catch (e) {
    if (e instanceof InsufficientFundsError) throw new HttpError(400, "Not enough balance");
    throw e;
  }
  await notifyFinanceHead(ctx, { type: "finance_withdrawal", title: "New withdrawal request", body: `${actor.displayName} requested ${formatNaira(input.amountKobo)} via ${methodLabel}`, link: "/finance" });
  return { payoutUsd: payout.netMicro / 1_000_000 };
}
