import { db } from "../../helpers/db";
import { HttpError } from "../../helpers/HttpError";
import { runEndpoint } from "../../helpers/runEndpoint";
import { schema, type OutputType } from "./cancel_POST.schema";

// The buyer can take back a voucher nobody has redeemed yet: the code stops working and the voucher's value returns to
// their wallet. The 5% gifting fee is not refunded.
export async function handle(request: Request) {
  return runEndpoint(request, { rule: "any", schema }, async (actor, input) => {
    return db.transaction().execute(async (trx) => {
      const v = await trx.selectFrom("giftVouchers").selectAll().where("id", "=", input.id).where("purchaserId", "=", actor.id).forUpdate().executeTakeFirst();
      if (!v) throw new HttpError(404, "Voucher not found");
      if (v.status === "redeemed") throw new HttpError(409, "Someone has already used this voucher.");
      if (v.status === "cancelled") throw new HttpError(409, "This voucher was already cancelled.");
      await trx.updateTable("giftVouchers").set({ status: "cancelled", cancelledAt: new Date() }).where("id", "=", v.id).execute();
      await trx
        .insertInto("ledgerEntries")
        .values({ userId: actor.id, kind: "voucher_refund", amountKobo: v.amountKobo, note: `Cancelled gift voucher ${v.code.slice(0, 9)}…`.slice(0, 120) })
        .execute();
      return { refundedKobo: v.amountKobo } satisfies OutputType;
    });
  });
}
