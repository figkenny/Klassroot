import { db } from "./db";
import { logAudit } from "./logAudit";
import { notify } from "./notify";

// Backend only. Marks one pending withdrawal as paid, or rejects it and returns the money to the member's balance.
// Returns false when it was not pending any more (already handled), so bulk runs can safely be repeated.
export async function settleWithdrawal(actorId: number, id: number, approve: boolean): Promise<boolean> {
  const info = await db.transaction().execute(async (trx) => {
    const wd = await trx
      .selectFrom("withdrawals")
      .select(["id", "userId", "amountKobo", "status"])
      .where("id", "=", id)
      .forUpdate()
      .executeTakeFirst();
    if (!wd || wd.status !== "pending") return null;
    await trx
      .updateTable("withdrawals")
      .set({ status: approve ? "paid" : "rejected", processedAt: new Date() })
      .where("id", "=", wd.id)
      .execute();
    if (!approve) {
      await trx
        .insertInto("ledgerEntries")
        .values({ userId: wd.userId, kind: "withdrawal_refund", amountKobo: wd.amountKobo, note: "Withdrawal rejected, balance returned" })
        .execute();
    }
    await logAudit(trx, {
      actorId,
      action: approve ? "withdrawal.paid" : "withdrawal.rejected",
      targetType: "withdrawal",
      targetId: wd.id,
      detail: `user ${wd.userId}, amount ${wd.amountKobo} kobo (finance)`,
    });
    return { userId: wd.userId };
  });
  if (!info) return false;
  await notify(info.userId, {
    type: approve ? "withdrawal_paid" : "withdrawal_failed",
    title: approve ? "Withdrawal paid" : "Withdrawal rejected",
    body: approve
      ? "Your withdrawal has been paid to your bank account."
      : "Your withdrawal was rejected and the money was returned to your balance.",
    link: "/dashboard",
  });
  return true;
}
