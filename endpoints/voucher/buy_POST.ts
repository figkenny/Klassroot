import { randomInt } from "crypto";
import { sql } from "kysely";
import { db } from "../../helpers/db";
import { getBalanceKobo } from "../../helpers/getBalanceKobo";
import { MAX_PER_DAY, expiryFrom, makeCode, shownStatus, validVoucherAmount, voucherFeeKobo, MIN_VOUCHER_KOBO, MAX_VOUCHER_KOBO } from "../../helpers/giftVouchers";
import { HttpError } from "../../helpers/HttpError";
import { runEndpoint } from "../../helpers/runEndpoint";
import type { VoucherView } from "../../helpers/voucherTypes";
import { formatNaira } from "../../helpers/formatNaira";
import { schema, type OutputType } from "./buy_POST.schema";

// Buying a gift voucher takes the money from the buyer's wallet and creates one or more codes, in ONE transaction.
export async function handle(request: Request) {
  return runEndpoint(request, { rule: "any", schema }, async (actor, input) => {
    if (actor.role === "admin") throw new HttpError(403, "Admin accounts can't buy vouchers. Use the Vouchers tab to create them.");
    if (!validVoucherAmount(input.amountKobo)) {
      throw new HttpError(400, `A voucher must be between ${formatNaira(MIN_VOUCHER_KOBO)} and ${formatNaira(MAX_VOUCHER_KOBO)}.`);
    }
    const feeEach = voucherFeeKobo(input.amountKobo);
    const total = (input.amountKobo + feeEach) * input.quantity;

    const result = await db.transaction().execute(async (trx) => {
      // lock the buyer so two purchases can't spend the same balance
      await trx.selectFrom("users").select("id").where("id", "=", actor.id).forUpdate().execute();
      const today = await trx
        .selectFrom("giftVouchers")
        .select(sql<number>`count(*)::int`.as("n"))
        .where("purchaserId", "=", actor.id)
        .where("createdAt", ">", new Date(Date.now() - 24 * 3600_000))
        .executeTakeFirstOrThrow();
      if (today.n + input.quantity > MAX_PER_DAY) {
        throw new HttpError(429, `You can buy up to ${MAX_PER_DAY} vouchers in 24 hours. Try again later.`);
      }
      const balance = await getBalanceKobo(trx, actor.id);
      if (balance < total) throw new HttpError(400, "Insufficient Balance, Add Funds to Your Account");

      await trx
        .insertInto("ledgerEntries")
        .values({
          userId: actor.id,
          kind: "voucher_purchase",
          amountKobo: -total,
          note: `Gift voucher${input.quantity > 1 ? `s x${input.quantity}` : ""} (${formatNaira(input.amountKobo)} each + ${formatNaira(feeEach)} fee)`.slice(0, 120),
        })
        .execute();

      const expiresAt = expiryFrom(new Date());
      const made: VoucherView[] = [];
      for (let i = 0; i < input.quantity; i++) {
        let row = undefined;
        for (let attempt = 0; attempt < 6 && !row; attempt++) {
          row = await trx
            .insertInto("giftVouchers")
            .values({
              code: makeCode((n) => randomInt(n)),
              amountKobo: input.amountKobo,
              feeKobo: feeEach,
              purchaserId: actor.id,
              message: input.message,
              recipientName: input.recipientName,
              expiresAt,
            })
            .onConflict((oc) => oc.column("code").doNothing())
            .returningAll()
            .executeTakeFirst();
        }
        if (!row) throw new HttpError(500, "Couldn't create the voucher. Please try again.");
        made.push({
          id: row.id,
          code: row.code,
          amountKobo: row.amountKobo,
          status: shownStatus(row),
          message: row.message,
          recipientName: row.recipientName,
          createdAt: new Date(row.createdAt).toISOString(),
          expiresAt: new Date(row.expiresAt).toISOString(),
          redeemedAt: null,
          redeemedByName: null,
        });
      }
      return { vouchers: made, balanceKobo: balance - total };
    });
    return result satisfies OutputType;
  });
}
