import { sql } from "kysely";
import { db } from "../../helpers/db";
import { formatNaira } from "../../helpers/formatNaira";
import { getBalanceKobo } from "../../helpers/getBalanceKobo";
import { MAX_BAD_TRIES_PER_HOUR, normalizeCode, shownStatus } from "../../helpers/giftVouchers";
import { HttpError } from "../../helpers/HttpError";
import { notify } from "../../helpers/notify";
import { ADMIN_PUBLIC_NAME } from "../../helpers/publicName";
import { runEndpoint } from "../../helpers/runEndpoint";
import { schema, type OutputType } from "./redeem_POST.schema";

const NOT_VALID = "That voucher code isn't valid. Check it and try again.";

// Turning a voucher into wallet money. The voucher is locked while it is used, so a code can only ever be redeemed once.
export async function handle(request: Request) {
  return runEndpoint(request, { rule: "any", schema }, async (actor, input) => {
    if (actor.role === "admin") throw new HttpError(403, "Admin accounts can't redeem vouchers.");

    // stop people guessing codes
    const bad = await db
      .selectFrom("voucherAttempts")
      .select(sql<number>`count(*)::int`.as("n"))
      .where("userId", "=", actor.id)
      .where("createdAt", ">", new Date(Date.now() - 3600_000))
      .executeTakeFirstOrThrow();
    if (bad.n >= MAX_BAD_TRIES_PER_HOUR) throw new HttpError(429, "Too many wrong codes. Please wait an hour and try again.");

    const code = normalizeCode(input.code);
    if (!code) {
      await db.insertInto("voucherAttempts").values({ userId: actor.id }).execute();
      throw new HttpError(404, NOT_VALID);
    }

    const done = await db.transaction().execute(async (trx) => {
      const v = await trx.selectFrom("giftVouchers").selectAll().where("code", "=", code).forUpdate().executeTakeFirst();
      if (!v) return { kind: "unknown" as const };
      if (v.purchaserId === actor.id) throw new HttpError(400, "You bought this voucher. Give it to someone else, or cancel it in My vouchers to get your money back.");
      const st = shownStatus(v);
      if (st === "redeemed") throw new HttpError(409, "This voucher has already been used.");
      if (st === "cancelled") throw new HttpError(409, "This voucher was cancelled.");
      if (st === "expired") throw new HttpError(409, `This voucher expired on ${new Date(v.expiresAt).toLocaleDateString("en-NG", { timeZone: "Africa/Lagos", day: "numeric", month: "long", year: "numeric" })}.`);

      await trx.selectFrom("users").select("id").where("id", "=", actor.id).forUpdate().execute();
      await trx.updateTable("giftVouchers").set({ status: "redeemed", redeemedBy: actor.id, redeemedAt: new Date() }).where("id", "=", v.id).execute();
      await trx
        .insertInto("ledgerEntries")
        .values({ userId: actor.id, kind: "voucher_redeem", amountKobo: v.amountKobo, note: `Gift voucher ${v.code.slice(0, 9)}…`.slice(0, 120) })
        .execute();
      let fromName = ADMIN_PUBLIC_NAME;
      if (v.purchaserId !== null) {
        const p = await trx.selectFrom("users").select("displayName").where("id", "=", v.purchaserId).executeTakeFirst();
        fromName = p?.displayName ?? "A friend";
      }
      return { kind: "ok" as const, v, fromName, balanceKobo: await getBalanceKobo(trx, actor.id) };
    });

    if (done.kind === "unknown") {
      await db.insertInto("voucherAttempts").values({ userId: actor.id }).execute();
      throw new HttpError(404, NOT_VALID);
    }

    await notify(actor.id, {
      type: "voucher",
      title: `${formatNaira(done.v.amountKobo)} added to your wallet`,
      body: `Gift voucher from ${done.fromName}. Spend it on classes, courses and the Quiz Arena.`,
      link: "/dashboard?tab=wallet",
    });
    if (done.v.purchaserId !== null) {
      await notify(done.v.purchaserId, {
        type: "voucher",
        title: "Your gift voucher was redeemed",
        body: `${actor.displayName} redeemed your ${formatNaira(done.v.amountKobo)} voucher.`,
        link: "/dashboard?tab=gifts",
      });
    }
    return { amountKobo: done.v.amountKobo, balanceKobo: done.balanceKobo, fromName: done.fromName } satisfies OutputType;
  });
}
