import { db } from "../../helpers/db";
import { formatNaira } from "../../helpers/formatNaira";
import { HttpError } from "../../helpers/HttpError";
import { runEndpoint } from "../../helpers/runEndpoint";
import { getCashableKobo } from "../../helpers/voucherCashable";
import { MIN_CASHOUT_KOBO, VOUCHER_CASHOUT_FEE_PERCENT, cashoutFeeKobo, cashoutNetKobo } from "../../helpers/walletFees";
import { schema, type OutputType } from "./cashout_POST.schema";

// Unlocks gift-voucher money for withdrawal. The member gives up 30% to Klassroot; the rest becomes withdrawable.
// Done in ONE transaction: the whole amount leaves the locked pool, and 70% comes back as withdrawable money.
export async function handle(request: Request) {
  return runEndpoint(request, { rule: "any", schema }, async (actor, input) => {
    if (actor.role === "admin") throw new HttpError(403, "Admin accounts can't use gift vouchers.");
    if (input.amountKobo < MIN_CASHOUT_KOBO) throw new HttpError(400, `The smallest amount you can cash out is ${formatNaira(MIN_CASHOUT_KOBO)}.`);
    const fee = cashoutFeeKobo(input.amountKobo);
    const net = cashoutNetKobo(input.amountKobo);

    await db.transaction().execute(async (trx) => {
      await trx.selectFrom("users").select("id").where("id", "=", actor.id).forUpdate().execute();
      const cashable = await getCashableKobo(trx, actor.id);
      if (input.amountKobo > cashable) {
        throw new HttpError(400, cashable > 0 ? `You can cash out up to ${formatNaira(cashable)} of gift money.` : "You have no gift voucher money to cash out.");
      }
      await trx.insertInto("voucherCashouts").values({ userId: actor.id, amountKobo: input.amountKobo, feeKobo: fee }).execute();
      await trx
        .insertInto("ledgerEntries")
        .values({ userId: actor.id, kind: "voucher_cashout", amountKobo: -input.amountKobo, note: `Gift money cash-out (${VOUCHER_CASHOUT_FEE_PERCENT}% fee)` })
        .execute();
      await trx
        .insertInto("ledgerEntries")
        .values({ userId: actor.id, kind: "voucher_cashout_net", amountKobo: net, note: "Gift money now withdrawable" })
        .execute();
    });
    return { amountKobo: input.amountKobo, feeKobo: fee, netKobo: net } satisfies OutputType;
  });
}
