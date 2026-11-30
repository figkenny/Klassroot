import { sql } from "kysely";
import { db } from "../../helpers/db";
import { runEndpoint } from "../../helpers/runEndpoint";
import { schema, type OutputType } from "./payouts_GET.schema";

const PAGE = 25;

// Admin: every withdrawal marked as paid, newest first: who received it, where it was sent and when.
export async function handle(request: Request) {
  return runEndpoint(request, { rule: "admin", schema }, async (_actor, input) => {
    const like = input.q ? `%${input.q.replace(/[%_\\]/g, "")}%` : null;
    const base = () => {
      let q = db.selectFrom("withdrawals").innerJoin("users", "users.id", "withdrawals.userId").where("withdrawals.status", "=", "paid");
      if (like) {
        q = q.where((eb) =>
          eb.or([
            eb("users.email", "ilike", like),
            eb("users.displayName", "ilike", like),
            eb("withdrawals.accountName", "ilike", like),
            eb("withdrawals.accountNumber", "ilike", like),
          ]),
        );
      }
      return q;
    };
    const rows = await base()
      .select([
        "withdrawals.id",
        "withdrawals.userId",
        "users.displayName as userName",
        "users.email as userEmail",
        "withdrawals.amountKobo",
        "withdrawals.feeKobo",
        "withdrawals.method",
        "withdrawals.bankName",
        "withdrawals.accountNumber",
        "withdrawals.accountName",
        "withdrawals.payoutUsdMicro",
        "withdrawals.createdAt",
        "withdrawals.processedAt",
      ])
      .orderBy("withdrawals.id", "desc")
      .limit(PAGE + 1)
      .offset((input.page ?? 0) * PAGE)
      .execute();
    const sum = await base()
      .select([sql<number>`coalesce(sum(withdrawals.amount_kobo),0)::bigint`.as("total"), sql<number>`count(*)::int`.as("n")])
      .executeTakeFirstOrThrow();
    return {
      payouts: rows.slice(0, PAGE).map((r) => ({
        id: r.id,
        userId: r.userId,
        userName: r.userName,
        userEmail: r.userEmail,
        amountKobo: r.amountKobo - (r.feeKobo ?? 0),
        feeKobo: r.feeKobo ?? 0,
        requestedKobo: r.amountKobo,
        method: r.method ?? "bank",
        bankName: r.bankName,
        accountNumber: r.accountNumber,
        accountName: r.accountName,
        payoutUsdMicro: r.payoutUsdMicro === null ? null : Number(r.payoutUsdMicro),
        requestedAt: new Date(r.createdAt).toISOString(),
        paidAt: r.processedAt ? new Date(r.processedAt).toISOString() : null,
      })),
      hasMore: rows.length > PAGE,
      totalKobo: Number(sum.total),
      count: Number(sum.n),
    } satisfies OutputType;
  });
}
