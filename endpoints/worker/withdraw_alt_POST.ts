import { ALT_LABEL, getAltPayoutSettings } from "../../helpers/altPayoutSettings";
import { computeUsdPayout, isValidPaypalEmail, isValidUsdtAddress } from "../../helpers/altPayoutRules";
import { db } from "../../helpers/db";
import { getBalanceKobo } from "../../helpers/getBalanceKobo";
import { getWithdrawableKobo } from "../../helpers/getWithdrawableKobo";
import { HttpError } from "../../helpers/HttpError";
import { formatNaira } from "../../helpers/formatNaira";
import { notifyFinanceHead } from "../../helpers/financeTeam";
import { runEndpoint } from "../../helpers/runEndpoint";
import { assertWithdrawAllowed } from "../../helpers/withdrawGuards";
import { withdrawalFeeKobo, withdrawalNetKobo } from "../../helpers/walletFees";
import { schema, type OutputType } from "./withdraw_alt_POST.schema";

// PayPal / USDT withdrawals. These are PAID BY HAND by the admin after review: this endpoint only sets the money
// aside and records exactly where and how much to send. Nothing is sent automatically.
const NEW_DESTINATION_LIMIT_KOBO = 5_000_000;
const NEW_DESTINATION_HOURS = 24;

export async function handle(request: Request) {
  return runEndpoint(request, { rule: "member", schema }, async (actor, input) => {
    await assertWithdrawAllowed(actor.id, input.amountKobo);

    const s = await getAltPayoutSettings();
    const cfg = input.method === "paypal" ? s.paypal : s.usdt;
    if (!cfg.enabled || s.koboPerUsd <= 0) {
      throw new HttpError(400, `${ALT_LABEL[input.method]} withdrawals aren't available right now.`);
    }

    // Destination checks
    let destination = input.destination.trim();
    let methodLabel: string = ALT_LABEL[input.method];
    if (input.method === "paypal") {
      destination = destination.toLowerCase();
      if (!isValidPaypalEmail(destination)) throw new HttpError(400, "Enter the email address of your PayPal account.");
    } else {
      if (!input.network) throw new HttpError(400, "Choose the USDT network (TRC20 or BEP20).");
      if (!isValidUsdtAddress(input.network, destination)) {
        throw new HttpError(400, `That doesn't look like a valid USDT ${input.network} address.`);
      }
      methodLabel = `USDT (${input.network})`;
    }

    // The server converts Naira to USD itself, from the admin's rate. The browser's number is never used.
    const payout = computeUsdPayout({ amountKobo: withdrawalNetKobo(input.amountKobo), koboPerUsd: s.koboPerUsd, feeUsdMicro: cfg.feeUsdMicro });
    if (!payout) throw new HttpError(400, "That amount is too small after the fee. Please withdraw a larger amount.");

    await db.transaction().execute(async (trx) => {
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

      const code = input.method === "paypal" ? "paypal" : `usdt-${input.network!.toLowerCase()}`;
      await trx
        .insertInto("bankAccounts")
        .values({
          userId: actor.id,
          bankCode: code,
          bankName: methodLabel,
          accountNumber: destination,
          accountName: destination,
          verified: false,
        })
        .onConflict((oc) => oc.columns(["userId", "bankCode", "accountNumber"]).doNothing())
        .execute();
      const dest = await trx
        .selectFrom("bankAccounts")
        .select("createdAt")
        .where("userId", "=", actor.id)
        .where("bankCode", "=", code)
        .where("accountNumber", "=", destination)
        .executeTakeFirstOrThrow();
      const ageHours = (Date.now() - new Date(dest.createdAt).getTime()) / 3_600_000;
      if (ageHours < NEW_DESTINATION_HOURS && input.amountKobo > NEW_DESTINATION_LIMIT_KOBO) {
        throw new HttpError(
          400,
          "For your security, withdrawals above ₦50,000 to a newly added payout destination are available 24 hours after you add it."
        );
      }

      await trx
        .insertInto("withdrawals")
        .values({
          userId: actor.id,
          amountKobo: input.amountKobo,
          bankName: methodLabel,
          accountNumber: destination,
          accountName: destination,
          method: input.method,
          feeKobo: withdrawalFeeKobo(input.amountKobo),
          payoutUsdMicro: String(payout.netMicro),
          feeUsdMicro: String(payout.feeMicro),
        })
        .execute();
      await trx
        .insertInto("ledgerEntries")
        .values({
          userId: actor.id,
          kind: "withdrawal",
          amountKobo: -input.amountKobo,
          note: `Withdrawal request (${methodLabel})`,
        })
        .execute();
    });
    await notifyFinanceHead({
      type: "finance_withdrawal",
      title: "New withdrawal request",
      body: `${actor.displayName} requested ${formatNaira(input.amountKobo)} via ${methodLabel}`,
      link: "/finance",
    });
    return { payoutUsd: payout.netMicro / 1_000_000 } satisfies OutputType;
  });
}