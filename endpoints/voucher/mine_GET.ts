import { db } from "../../helpers/db";
import { shownStatus } from "../../helpers/giftVouchers";
import { ADMIN_PUBLIC_NAME } from "../../helpers/publicName";
import { runEndpoint } from "../../helpers/runEndpoint";
import { getCashableKobo } from "../../helpers/voucherCashable";
import type { OutputType } from "./mine_GET.schema";

// The vouchers I bought (with their codes) and the ones I redeemed.
export async function handle(request: Request) {
  return runEndpoint(request, { rule: "any" }, async (actor) => {
    const [bought, received] = await Promise.all([
      db
        .selectFrom("giftVouchers")
        .leftJoin("users", "users.id", "giftVouchers.redeemedBy")
        .select([
          "giftVouchers.id",
          "giftVouchers.code",
          "giftVouchers.amountKobo",
          "giftVouchers.status",
          "giftVouchers.message",
          "giftVouchers.recipientName",
          "giftVouchers.createdAt",
          "giftVouchers.expiresAt",
          "giftVouchers.redeemedAt",
          "users.displayName as redeemedByName",
        ])
        .where("giftVouchers.purchaserId", "=", actor.id)
        .orderBy("giftVouchers.id", "desc")
        .limit(100)
        .execute(),
      db
        .selectFrom("giftVouchers")
        .leftJoin("users", "users.id", "giftVouchers.purchaserId")
        .select(["giftVouchers.id", "giftVouchers.amountKobo", "giftVouchers.redeemedAt", "giftVouchers.message", "users.displayName as fromName"])
        .where("giftVouchers.redeemedBy", "=", actor.id)
        .orderBy("giftVouchers.redeemedAt", "desc")
        .limit(50)
        .execute(),
    ]);
    return {
      cashableKobo: await getCashableKobo(db, actor.id),
      bought: bought.map((v) => ({
        id: v.id,
        code: v.code,
        amountKobo: v.amountKobo,
        status: shownStatus(v),
        message: v.message,
        recipientName: v.recipientName,
        createdAt: new Date(v.createdAt).toISOString(),
        expiresAt: new Date(v.expiresAt).toISOString(),
        redeemedAt: v.redeemedAt ? new Date(v.redeemedAt).toISOString() : null,
        redeemedByName: v.redeemedByName,
      })),
      received: received.map((v) => ({
        id: v.id,
        amountKobo: v.amountKobo,
        redeemedAt: v.redeemedAt ? new Date(v.redeemedAt).toISOString() : new Date().toISOString(),
        message: v.message,
        fromName: v.fromName ?? ADMIN_PUBLIC_NAME,
      })),
    } satisfies OutputType;
  });
}
