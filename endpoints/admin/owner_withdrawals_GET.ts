import { sql } from "kysely";
import { db } from "../../helpers/db";
import { getFreshIncomeKobo } from "../../helpers/ownerIncome";
import { runEndpoint } from "../../helpers/runEndpoint";
import type { OutputType } from "./owner_withdrawals_GET.schema";

// Admin: how much of Klassroot's own earnings can still be withdrawn, and the withdrawals made so far.
export async function handle(request: Request) {
  return runEndpoint(request, { rule: "admin" }, async () => {
    const [earnedKobo, used, items] = await Promise.all([
      getFreshIncomeKobo(),
      db
        .selectFrom("ownerWithdrawals")
        .select(sql<number>`coalesce(sum(amount_kobo), 0)::int`.as("total"))
        .where("status", "in", ["pending", "paid"])
        .executeTakeFirstOrThrow(),
      db.selectFrom("ownerWithdrawals").selectAll().orderBy("createdAt", "desc").limit(50).execute(),
    ]);
    return {
      earnedKobo,
      setAsideKobo: used.total,
      availableKobo: Math.max(0, earnedKobo - used.total),
      items: items.map((w) => ({
        id: w.id,
        amountKobo: w.amountKobo,
        bankName: w.bankName,
        accountNumber: w.accountNumber,
        accountName: w.accountName,
        status: w.status as "pending" | "paid" | "cancelled",
        createdAt: new Date(w.createdAt),
        processedAt: w.processedAt ? new Date(w.processedAt) : null,
      })),
    } satisfies OutputType;
  });
}
