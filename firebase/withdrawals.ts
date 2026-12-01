import { HttpError } from "../helpers/HttpError";
import { formatNaira } from "../helpers/formatNaira";
import { PAYMENT_DAY_CLOSED_MESSAGE, isPaymentDay } from "../helpers/paymentDay";
import { WITHDRAWAL_FEE_PERCENT, withdrawalFeeKobo, withdrawalNetKobo } from "../helpers/walletFees";
import { C } from "./collections";
import type { Ctx } from "./context";
import { nextNumericId } from "./counters";
import { InsufficientFundsError, applyLedger, readWallet, walletView } from "./money";
import { notificationWrite, notifyFinanceHead } from "./notify";
import { isPaystackConfigured, paystack } from "./paystack";

// Withdrawals above this to a bank account added in the last 24 hours are blocked (anti-fraud)
const NEW_ACCOUNT_LIMIT_KOBO = 5_000_000;
const NEW_ACCOUNT_HOURS = 24;

export type RiskLevel = "LOW" | "MEDIUM" | "HIGH" | "BLOCKED";
export const riskFromScore = (score: number): RiskLevel => (score >= 9 ? "BLOCKED" : score >= 6 ? "HIGH" : score >= 3 ? "MEDIUM" : "LOW");

export async function getRiskLevel(ctx: Ctx, userId: number) {
  const { score } = await ctx.fs.aggregate(
    C.fraudFlags,
    { where: [["userId", "==", userId], ["resolved", "==", false], ["createdAt", ">", new Date(Date.now() - 30 * 24 * 3600_000)]] },
    [{ alias: "score", sumField: "severity" }]
  );
  return { level: riskFromScore(score), score };
}

export async function getWithdrawLimits(ctx: Ctx) {
  const num = async (k: string) => Math.max(0, parseInt((await ctx.fs.get<{ value: string }>(`${C.appSettings}/${k}`))?.data.value ?? "0", 10) || 0);
  const [minKobo, maxKobo, dailyKobo, weeklyKobo] = await Promise.all([num("withdraw_min_kobo"), num("withdraw_max_kobo"), num("withdraw_daily_kobo"), num("withdraw_weekly_kobo")]);
  return { minKobo, maxKobo, dailyKobo, weeklyKobo };
}

// Rules every withdrawal must pass before money is set aside (same rules as the SQL version).
export async function assertWithdrawAllowed(ctx: Ctx, userId: number, amountKobo: number): Promise<void> {
  if (isPaymentDay()) throw new HttpError(400, PAYMENT_DAY_CLOSED_MESSAGE);
  const risk = await getRiskLevel(ctx, userId);
  if (risk.level === "HIGH" || risk.level === "BLOCKED") throw new HttpError(403, "Your withdrawal needs a quick review by our team. Please contact support.");
  const limits = await getWithdrawLimits(ctx);
  if (limits.minKobo > 0 && amountKobo < limits.minKobo) throw new HttpError(400, `Minimum withdrawal is ${formatNaira(limits.minKobo)}`);
  if (limits.maxKobo > 0 && amountKobo > limits.maxKobo) throw new HttpError(400, `Maximum withdrawal is ${formatNaira(limits.maxKobo)} per request`);
  const windowSum = async (ms: number) =>
    (await ctx.fs.aggregate(C.withdrawals, { where: [["userId", "==", userId], ["status", "in", ["pending", "paid"]], ["createdAt", ">", new Date(Date.now() - ms)]] }, [{ alias: "n", sumField: "amountKobo" }])).n;
  if (limits.dailyKobo > 0 && (await windowSum(24 * 3600_000)) + amountKobo > limits.dailyKobo) throw new HttpError(400, `Daily withdrawal limit is ${formatNaira(limits.dailyKobo)}. Please try again tomorrow.`);
  if (limits.weeklyKobo > 0 && (await windowSum(7 * 24 * 3600_000)) + amountKobo > limits.weeklyKobo) throw new HttpError(400, `Weekly withdrawal limit is ${formatNaira(limits.weeklyKobo)}.`);
}

export type WithdrawInput = { amountKobo: number; bankCode?: string; bankName: string; accountNumber: string; accountName?: string };
export type WithdrawalDoc = { id: number; userId: number; amountKobo: number; feeKobo: number; bankName: string; accountNumber: string; accountName: string; status: "pending" | "paid" | "rejected"; createdAt: Date; processedAt: Date | null };

export async function requestWithdrawal(ctx: Ctx, actor: { id: number; displayName: string }, input: WithdrawInput): Promise<void> {
  await assertWithdrawAllowed(ctx, actor.id, input.amountKobo);

  // The account name comes from the bank, never from the browser, whenever we can verify it
  let accountName = input.accountName?.trim() ?? "";
  let verified = false;
  if (isPaystackConfigured(ctx) && input.bankCode) {
    try {
      const res = await paystack<{ account_name: string }>(ctx, `/bank/resolve?account_number=${encodeURIComponent(input.accountNumber)}&bank_code=${encodeURIComponent(input.bankCode)}`);
      accountName = res.data.account_name;
      verified = true;
    } catch {
      throw new HttpError(400, "We couldn't verify that bank account. Check the bank and account number.");
    }
  }
  if (accountName.length < 2) throw new HttpError(400, "Account name is required");

  const bankCode = input.bankCode || "manual";
  const accountPath = `bankAccounts/${actor.id}_${bankCode}_${input.accountNumber}`;
  const fee = withdrawalFeeKobo(input.amountKobo);

  try {
    await ctx.fs.transaction(async (tx) => {
      // the wallet is read inside the transaction: two withdrawals at once can't both spend the same balance
      const wallet = walletView(await readWallet(tx, actor.id));
      if (input.amountKobo > wallet.balanceKobo) throw new HttpError(400, "Not enough balance");
      if (input.amountKobo > wallet.withdrawableKobo) {
        throw new HttpError(400, "Only money you earned can be withdrawn. Deposited money stays in your balance for classes and other Klassroot payments.");
      }
      const now = new Date();
      const account = await tx.get<{ createdAt: Date }>(accountPath);
      const createdAt = account?.data.createdAt ?? now;
      if (!account) tx.write({ type: "set", path: accountPath, data: { userId: actor.id, bankCode, bankName: input.bankName, accountNumber: input.accountNumber, accountName, verified, createdAt: now } });
      if ((now.getTime() - createdAt.getTime()) / 3_600_000 < NEW_ACCOUNT_HOURS && input.amountKobo > NEW_ACCOUNT_LIMIT_KOBO) {
        throw new HttpError(400, "For your security, withdrawals above ₦50,000 to a newly added bank account are available 24 hours after you add it.");
      }
      const id = await nextNumericId(tx, "withdrawals");
      tx.write({ type: "set", path: `${C.withdrawals}/${id}`, mustNotExist: true, data: { id, userId: actor.id, amountKobo: input.amountKobo, feeKobo: fee, bankName: input.bankName, bankCode, accountNumber: input.accountNumber, accountName, status: "pending", createdAt: now, processedAt: null } });
      await applyLedger(tx, [{ userId: actor.id, kind: "withdrawal", amountKobo: -input.amountKobo, note: `Withdrawal request (${WITHDRAWAL_FEE_PERCENT}% fee ${formatNaira(fee)})` }]);
    });
  } catch (e) {
    if (e instanceof InsufficientFundsError) throw new HttpError(400, "Not enough balance");
    throw e;
  }
  await notifyFinanceHead(ctx, {
    type: "finance_withdrawal",
    title: "New withdrawal request",
    body: `${actor.displayName} requested ${formatNaira(input.amountKobo)}. Pay ${formatNaira(withdrawalNetKobo(input.amountKobo))} after the ${WITHDRAWAL_FEE_PERCENT}% fee.`,
    link: "/finance",
  });
}

// Marks one pending withdrawal as paid, or rejects it and returns the money. false = it was not pending any more.
export async function settleWithdrawal(ctx: Ctx, actorId: number, id: number, approve: boolean): Promise<boolean> {
  const path = `${C.withdrawals}/${id}`;
  const info = await ctx.fs.transaction(async (tx) => {
    const wd = await tx.get<WithdrawalDoc>(path);
    if (!wd || wd.data.status !== "pending") return null;
    const now = new Date();
    tx.write({ type: "update", path, data: { status: approve ? "paid" : "rejected", processedAt: now } });
    if (!approve) await applyLedger(tx, [{ userId: wd.data.userId, kind: "withdrawal_refund", amountKobo: wd.data.amountKobo, note: "Withdrawal rejected, balance returned" }]);
    tx.write({ type: "set", path: `auditLog/${crypto.randomUUID().replace(/-/g, "")}`, data: { actorId, action: approve ? "withdrawal.paid" : "withdrawal.rejected", targetType: "withdrawal", targetId: id, detail: `user ${wd.data.userId}, amount ${wd.data.amountKobo} kobo (finance)`, createdAt: now } });
    tx.write(notificationWrite(wd.data.userId, {
      type: approve ? "withdrawal_paid" : "withdrawal_failed",
      title: approve ? "Withdrawal paid" : "Withdrawal rejected",
      body: approve ? "Your withdrawal has been paid to your bank account." : "Your withdrawal was rejected and the money was returned to your balance.",
      link: "/dashboard",
    }));
    return true;
  });
  return !!info;
}
