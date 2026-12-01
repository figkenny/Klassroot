import { sql } from "kysely";
import { db } from "../../helpers/db";
import { requireFinance } from "../../helpers/financeTeam";
import { runEndpoint } from "../../helpers/runEndpoint";
import type { OutputType } from "./queue_GET.schema";

// Every pending withdrawal request, oldest first, for the Finance Department to pay in bulk.
export async function handle(request: Request) {
  return runEndpoint(request, { rule: "any" }, async (actor) => {
    const access = await requireFinance(actor);
    const rows = await db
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
        // the Paystack bank code saved when the member added this account (needed for Paystack bulk transfers)
        sql<string | null>`(select b.bank_code from bank_accounts b where b.user_id = withdrawals.user_id and b.account_number = withdrawals.account_number and b.bank_code <> 'manual' limit 1)`.as("bankCode"),
      ])
      .where("withdrawals.status", "=", "pending")
      .orderBy("withdrawals.createdAt", "asc")
      .limit(2000)
      .execute();
    // amountKobo is what must be PAID (the request minus Klassroot's withdrawal fee); requestedKobo is what left the member's balance
    const items = rows.map(({ payoutUsdMicro, amountKobo, ...w }) => ({
      ...w,
      amountKobo: amountKobo - w.feeKobo,
      requestedKobo: amountKobo,
      payoutUsd: payoutUsdMicro === null ? null : Number(payoutUsdMicro) / 1_000_000,
      createdAt: new Date(w.createdAt).toISOString(),
    }));
    return {
      role: access.role,
      isAdmin: access.isAdmin,
      canPay: access.canPay,
      items,
      totalKobo: items.reduce((s, i) => s + i.amountKobo, 0),
    } satisfies OutputType;
  });
}
