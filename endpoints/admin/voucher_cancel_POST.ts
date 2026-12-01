import { db } from "../../helpers/db";
import { HttpError } from "../../helpers/HttpError";
import { logAudit } from "../../helpers/logAudit";
import { runEndpoint } from "../../helpers/runEndpoint";
import { schema, type OutputType } from "./voucher_cancel_POST.schema";

// Admin only. Stops an unredeemed voucher working. If a member bought it, their money goes back to their wallet.
export async function handle(request: Request) {
  return runEndpoint(request, { rule: "admin", schema }, async (actor, input) => {
    return db.transaction().execute(async (trx) => {
      const v = await trx.selectFrom("giftVouchers").selectAll().where("id", "=", input.id).forUpdate().executeTakeFirst();
      if (!v) throw new HttpError(404, "Voucher not found");
      if (v.status === "redeemed") throw new HttpError(409, "This voucher has already been redeemed.");
      if (v.status === "cancelled") throw new HttpError(409, "This voucher was already cancelled.");
      // when Klassroot cancels a member's voucher, the gifting fee goes back too (and no longer counts as income)
      await trx.updateTable("giftVouchers").set({ status: "cancelled", cancelledAt: new Date(), feeKobo: 0 }).where("id", "=", v.id).execute();
      let refunded = 0;
      if (v.purchaserId !== null) {
        refunded = v.amountKobo + v.feeKobo;
        await trx
          .insertInto("ledgerEntries")
          .values({ userId: v.purchaserId, kind: "voucher_refund", amountKobo: refunded, note: `Gift voucher ${v.code.slice(0, 9)}… cancelled by Klassroot`.slice(0, 120) })
          .execute();
      }
      await logAudit(trx, { actorId: actor.id, action: "voucher_cancelled", targetType: "voucher", targetId: v.id, detail: `${v.code} refund ${refunded / 100} NGN` });
      return { ok: true, refundedKobo: refunded } satisfies OutputType;
    });
  });
}
