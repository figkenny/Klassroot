import { db } from "./db";
import { HttpError } from "./HttpError";
import { notify } from "./notify";
import { paystack, type PaystackTransaction } from "./paystack";
import { REFERRAL_MIN_DEPOSIT_KOBO, rewardReferral } from "./rewardReferral";

export type DepositCheck = "confirmed" | "pending" | "unknown";

// Backend only. The ONLY way online deposits turn into balance. It never trusts the browser or the webhook body:
// it asks Paystack directly, then checks the reference, currency and amount. Safe to call many times (webhook +
// return page): a deposit is credited exactly once.
export async function confirmPaystackDeposit(reference: string): Promise<DepositCheck> {
  const dep = await db
    .selectFrom("deposits")
    .select(["id", "userId", "amountKobo", "status", "provider"])
    .where("reference", "=", reference)
    .executeTakeFirst();
  if (!dep || dep.provider !== "paystack") return "unknown";
  if (dep.status === "confirmed") return "confirmed";
  if (dep.status !== "pending") return "unknown";

  let tx: PaystackTransaction | null = null;
  try {
    const res = await paystack<PaystackTransaction>(`/transaction/verify/${encodeURIComponent(reference)}`);
    tx = res.data;
  } catch (e) {
    // 404 = the customer hasn't started paying yet; anything else is a temporary problem
    if (!(e instanceof HttpError) || e.status !== 404) console.error("deposit verify failed", e);
    return "pending";
  }
  if (!tx || tx.status !== "success") return "pending";
  if (tx.reference !== reference || tx.currency !== "NGN" || Number(tx.amount) < dep.amountKobo) {
    console.error("deposit verification mismatch", { reference, status: tx.status, currency: tx.currency, amount: tx.amount });
    return "pending";
  }

  const credited = await db.transaction().execute(async (trx) => {
    const locked = await trx
      .selectFrom("deposits")
      .select(["id", "status"])
      .where("id", "=", dep.id)
      .forUpdate()
      .executeTakeFirstOrThrow();
    if (locked.status !== "pending") return false;
    await trx
      .updateTable("deposits")
      .set({ status: "confirmed", processedAt: new Date(), providerTxId: String(tx.id) })
      .where("id", "=", dep.id)
      .execute();
    await trx
      .insertInto("ledgerEntries")
      .values({ userId: dep.userId, kind: "deposit", amountKobo: dep.amountKobo, note: `Online deposit ${reference}` })
      .execute();
    return true;
  });

  if (credited) {
    await notify(dep.userId, {
      type: "payment",
      title: "Deposit received",
      body: "Your payment was successful and your balance has been updated.",
      link: "/dashboard",
    });
    if (dep.amountKobo >= REFERRAL_MIN_DEPOSIT_KOBO) await rewardReferral(dep.userId);
  }
  return "confirmed";
}