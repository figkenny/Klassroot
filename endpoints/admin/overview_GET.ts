import { sql } from "kysely";
import { db } from "../../helpers/db";
import { cachedStat } from "../../helpers/cachedStat";
import { isPaystackConfigured } from "../../helpers/paystack";
import { getFreshIncomeKobo, getTotalIncomeKobo } from "../../helpers/ownerIncome";
import { runEndpoint } from "../../helpers/runEndpoint";
import type { OutputType } from "./overview_GET.schema";

export async function handle(request: Request) {
  return runEndpoint(request, { rule: "admin" }, async () => {
    // member counts and the paid-out total scan whole tables, so they are shared for 60 seconds
    const [counts, paid, setting, deposits, withdrawals, invites, offers] = await Promise.all([
      cachedStat("admin_member_counts", 60_000, () =>
        db
          .selectFrom("users")
          .select([
            sql<number>`count(*) filter (where account_type = 'worker' and role = 'user')::int`.as("workers"),
            sql<number>`count(*) filter (where account_type = 'employer' and role = 'user')::int`.as("employers"),
          ])
          .executeTakeFirstOrThrow()
      ),
      cachedStat("admin_paid_out", 60_000, () =>
        db
          .selectFrom("withdrawals")
          .select(sql<number>`coalesce(sum(amount_kobo), 0)::int`.as("total"))
          .where("status", "=", "paid")
          .executeTakeFirstOrThrow()
      ),
      db.selectFrom("appSettings").select("value").where("key", "=", "payment_instructions").executeTakeFirst(),
      db
        .selectFrom("deposits")
        .innerJoin("users", "users.id", "deposits.userId")
        .select([
          "deposits.id",
          "deposits.amountKobo",
          "deposits.reference",
          "users.displayName as userName",
          "users.email as userEmail",
          "deposits.createdAt",
        ])
        .where("deposits.status", "=", "pending")
        .where("deposits.provider", "is", null)
        .orderBy("deposits.createdAt", "asc")
        .limit(200)
        .execute(),
      db
        .selectFrom("withdrawals")
        .innerJoin("users", "users.id", "withdrawals.userId")
        .select([
          "withdrawals.id",
          "withdrawals.amountKobo",
          "withdrawals.feeKobo",
          "withdrawals.bankName",
          "withdrawals.accountNumber",
          "withdrawals.accountName",
          "withdrawals.method",
          "withdrawals.payoutUsdMicro",
          "users.displayName as userName",
          "users.email as userEmail",
          "withdrawals.createdAt",
        ])
        .where("withdrawals.status", "=", "pending")
        .orderBy("withdrawals.createdAt", "asc")
        .limit(200)
        .execute(),
      db
        .selectFrom("invites")
        .select(["id", "email", "displayName", "token", "claimedUserId", "createdAt"])
        .orderBy("createdAt", "desc")
        .limit(500)
        .execute(),
      db
        .selectFrom("tasks")
        .select([
          "id",
          "title",
          "platform",
          "action",
          "priceKobo",
          "slotsTotal",
          sql<number>`(select count(*)::int from submissions s where s.task_id = tasks.id and s.status <> 'rejected')`.as("used"),
        ])
        .where("employerId", "is", null)
        .orderBy("createdAt", "desc")
        .limit(50)
        .execute(),
    ]);

    // everything members have put in: confirmed deposits only (pending and rejected ones never reached a balance)
    const deposited = await cachedStat("admin_deposited", 60_000, () =>
      db
        .selectFrom("deposits")
        .select(sql<number>`coalesce(sum(amount_kobo), 0)::int`.as("total"))
        .where("status", "=", "confirmed")
        .executeTakeFirstOrThrow()
    );

    // what members could withdraw right now (same rule as the member's own Withdraw screen, summed over everyone),
    // and what the owner can still spend (Klassroot's earnings minus what is already set aside or withdrawn)
    const [withdrawable, ownerAvail] = await Promise.all([
      cachedStat("admin_withdrawable_total", 30_000, async () => {
        const r = await sql<{ total: number }>`
          WITH per AS (
            SELECT le.user_id,
                   coalesce(sum(le.amount_kobo), 0) AS bal,
                   coalesce(sum(le.amount_kobo) FILTER (WHERE le.kind IN ('deposit','voucher_redeem','transfer_in')), 0) AS dep,
                   coalesce(-sum(le.amount_kobo) FILTER (WHERE le.kind IN ('classroom_payment','course_payment','task_funding','quiz_entry','tutor_fee','refund','transfer_out','voucher_purchase','voucher_refund','voucher_cashout','pq_subscription')), 0) AS spent
            FROM ledger_entries le
            JOIN users u ON u.id = le.user_id AND u.role = 'user'
            GROUP BY le.user_id
          )
          SELECT coalesce(sum(greatest(0, bal - least(greatest(0, dep - greatest(0, spent)), greatest(0, bal)))), 0)::bigint::int AS total FROM per`.execute(db);
        return { total: r.rows[0]?.total ?? 0 };
      }),
      (async () => {
        const [earned, used] = await Promise.all([
          getFreshIncomeKobo(),
          db
            .selectFrom("ownerWithdrawals")
            .select(sql<number>`coalesce(sum(amount_kobo), 0)::int`.as("total"))
            .where("status", "in", ["pending", "paid"])
            .executeTakeFirstOrThrow(),
        ]);
        return { earned, setAside: used.total, available: Math.max(0, earned - used.total) };
      })(),
    ]);

    const referralSetting = await db
      .selectFrom("appSettings")
      .select("value")
      .where("key", "=", "referral_reward_kobo")
      .executeTakeFirst();

    return {
      stats: {
        workers: counts.workers,
        employers: counts.employers,
        ownerFeeKobo: await getTotalIncomeKobo(),
        paidOutKobo: paid.total,
        depositedKobo: deposited.total,
        withdrawableKobo: withdrawable.total,
        ownerAvailableKobo: ownerAvail.available,
      },
      paymentInstructions: setting?.value ?? "",
      payments: {
        paystackConnected: isPaystackConfigured(),
      },
      referralRewardKobo: Math.max(0, parseInt(referralSetting?.value ?? "0", 10) || 0),
      deposits: deposits.map((d) => ({ ...d, createdAt: new Date(d.createdAt) })),
      // amountKobo is what must be PAID (the request minus the withdrawal fee)
      withdrawals: withdrawals.map(({ payoutUsdMicro, amountKobo, ...w }) => ({
        ...w,
        amountKobo: amountKobo - w.feeKobo,
        requestedKobo: amountKobo,
        payoutUsd: payoutUsdMicro === null ? null : Number(payoutUsdMicro) / 1_000_000,
        createdAt: new Date(w.createdAt),
      })),
      invites: invites.map((i) => ({
        id: i.id,
        email: i.email,
        displayName: i.displayName,
        token: i.token,
        claimed: i.claimedUserId !== null,
        createdAt: new Date(i.createdAt),
      })),
      offers,
    } satisfies OutputType;
  });
}