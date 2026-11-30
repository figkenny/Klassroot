import { db } from "../../helpers/db";
import { isPaystackConfigured, paystack } from "../../helpers/paystack";
import { getBalanceKobo } from "../../helpers/getBalanceKobo";
import { getWithdrawableKobo } from "../../helpers/getWithdrawableKobo";
import { HttpError } from "../../helpers/HttpError";
import { formatNaira } from "../../helpers/formatNaira";
import { notifyFinanceHead } from "../../helpers/financeTeam";
import { runEndpoint } from "../../helpers/runEndpoint";
import { assertWithdrawAllowed } from "../../helpers/withdrawGuards";
import { WITHDRAWAL_FEE_PERCENT, withdrawalFeeKobo, withdrawalNetKobo } from "../../helpers/walletFees";
import { schema, type OutputType } from "./withdraw_POST.schema";

// Withdrawals above this to a bank account added in the last 24 hours are blocked (anti-fraud)
const NEW_ACCOUNT_LIMIT_KOBO = 5_000_000;
const NEW_ACCOUNT_HOURS = 24;

export async function handle(request: Request) {
  return runEndpoint(request, { rule: "member", schema }, async (actor, input) => {
    // Fraud-risk hold and admin-configured limits (shared with PayPal / USDT withdrawals)
    await assertWithdrawAllowed(actor.id, input.amountKobo);

    // The account name comes from the bank, never from the browser, whenever we can verify it
    let accountName = input.accountName?.trim() ?? "";
    let verified = false;
    if (isPaystackConfigured() && input.bankCode) {
      try {
        const res = await paystack<{ account_name: string }>(
          `/bank/resolve?account_number=${encodeURIComponent(input.accountNumber)}&bank_code=${encodeURIComponent(input.bankCode)}`
        );
        accountName = res.data.account_name;
        verified = true;
      } catch {
        throw new HttpError(400, "We couldn't verify that bank account. Check the bank and account number.");
      }
    }
    if (accountName.length < 2) throw new HttpError(400, "Account name is required");

    await db.transaction().execute(async (trx) => {
      // lock the user row so two withdrawals can't spend the same balance
      await trx.selectFrom("users").select("id").where("id", "=", actor.id).forUpdate().execute();
      const balance = await getBalanceKobo(trx, actor.id);
      if (input.amountKobo > balance) throw new HttpError(400, "Not enough balance");
      const { withdrawableKobo } = await getWithdrawableKobo(trx, actor.id);
      if (input.amountKobo > withdrawableKobo) {
        throw new HttpError(
          400,
          "Only money you earned can be withdrawn. Deposited money stays in your balance for classes and other Klassroot payments."
        );
      }

      const bankCode = input.bankCode || "manual";
      await trx
        .insertInto("bankAccounts")
        .values({
          userId: actor.id,
          bankCode,
          bankName: input.bankName,
          accountNumber: input.accountNumber,
          accountName,
          verified,
        })
        .onConflict((oc) => oc.columns(["userId", "bankCode", "accountNumber"]).doNothing())
        .execute();
      const account = await trx
        .selectFrom("bankAccounts")
        .select("createdAt")
        .where("userId", "=", actor.id)
        .where("bankCode", "=", bankCode)
        .where("accountNumber", "=", input.accountNumber)
        .executeTakeFirstOrThrow();
      const ageHours = (Date.now() - new Date(account.createdAt).getTime()) / 3_600_000;
      if (ageHours < NEW_ACCOUNT_HOURS && input.amountKobo > NEW_ACCOUNT_LIMIT_KOBO) {
        throw new HttpError(
          400,
          "For your security, withdrawals above ₦50,000 to a newly added bank account are available 24 hours after you add it."
        );
      }

      await trx
        .insertInto("withdrawals")
        .values({
          userId: actor.id,
          amountKobo: input.amountKobo,
          bankName: input.bankName,
          accountNumber: input.accountNumber,
          accountName,
          feeKobo: withdrawalFeeKobo(input.amountKobo),
        })
        .execute();
      await trx
        .insertInto("ledgerEntries")
        .values({
          userId: actor.id,
          kind: "withdrawal",
          amountKobo: -input.amountKobo,
          note: `Withdrawal request (${WITHDRAWAL_FEE_PERCENT}% fee ${formatNaira(withdrawalFeeKobo(input.amountKobo))})`,
        })
        .execute();
    });
    await notifyFinanceHead({
      type: "finance_withdrawal",
      title: "New withdrawal request",
      body: `${actor.displayName} requested ${formatNaira(input.amountKobo)}. Pay ${formatNaira(withdrawalNetKobo(input.amountKobo))} after the ${WITHDRAWAL_FEE_PERCENT}% fee.`,
      link: "/finance",
    });
    return { ok: true } satisfies OutputType;
  });
}
