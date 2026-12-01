import { sql, type Kysely } from "kysely";
import type { DB } from "./schema";
import { getWithdrawableKobo } from "./getWithdrawableKobo";

// Backend only. How much redeemed gift-voucher money a member can still cash out: what they redeemed, minus what they
// already cashed out, and never more than the money that is actually still locked in their balance.
export async function getCashableKobo(conn: Pick<Kysely<DB>, "selectFrom">, userId: number): Promise<number> {
  const row = await conn
    .selectFrom("ledgerEntries")
    .select(sql<number>`coalesce(sum(amount_kobo) filter (where kind = 'voucher_redeem'), 0)::int`.as("redeemed"))
    .where("userId", "=", userId)
    .executeTakeFirstOrThrow();
  const cashed = await conn
    .selectFrom("voucherCashouts")
    .select(sql<number>`coalesce(sum(amount_kobo), 0)::int`.as("n"))
    .where("userId", "=", userId)
    .executeTakeFirstOrThrow();
  const w = await getWithdrawableKobo(conn, userId);
  return Math.max(0, Math.min(row.redeemed - cashed.n, w.lockedKobo));
}
