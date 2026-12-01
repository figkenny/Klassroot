import { sql, type Kysely } from "kysely";
import type { DB } from "./schema";
import { computeWithdrawable } from "./walletRules";

// Backend only.
// Redeemed gift voucher money is treated like a deposit: spendable on Klassroot, withdrawable only once spent.
// "spent" is money paid out on Klassroot services (tasks, classes, courses, quiz entries) minus anything refunded.
export async function getWithdrawableKobo(conn: Pick<Kysely<DB>, "selectFrom">, userId: number) {
  const row = await conn
    .selectFrom("ledgerEntries")
    .select([
      sql<number>`coalesce(sum(amount_kobo), 0)::int`.as("balance"),
      // money that arrives as a deposit, a redeemed voucher or a transfer from another member stays locked until spent
      sql<number>`coalesce(sum(amount_kobo) filter (where kind in ('deposit', 'voucher_redeem', 'transfer_in')), 0)::int`.as("deposits"),
      // sending locked money on (a transfer or a voucher) counts as spending it, because the person who receives it gets it locked
      sql<number>`coalesce(-sum(amount_kobo) filter (where kind in ('classroom_payment', 'course_payment', 'task_funding', 'quiz_entry', 'tutor_fee', 'refund', 'transfer_out', 'voucher_purchase', 'voucher_refund', 'voucher_cashout', 'pq_subscription')), 0)::int`.as("spent"),
    ])
    .where("userId", "=", userId)
    .executeTakeFirstOrThrow();
  const w = computeWithdrawable({ balanceKobo: row.balance, depositsKobo: row.deposits, spentKobo: row.spent });
  return { balanceKobo: row.balance, ...w };
}
