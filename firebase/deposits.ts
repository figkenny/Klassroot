import { HttpError } from "../helpers/HttpError";
import { C } from "./collections";
import type { Ctx } from "./context";
import { nextNumericId } from "./counters";
import { DuplicateLedgerError, applyLedger } from "./money";
import { notificationWrite } from "./notify";
import { REFERRAL_MIN_DEPOSIT_KOBO, rewardReferral } from "./rewards";
import { paystack, type PaystackTransaction } from "./paystack";

export type DepositDoc = { id?: number; userId: number; amountKobo: number; reference: string; provider: string; status: "pending" | "confirmed" | "rejected"; createdAt: Date; processedAt: Date | null; providerTxId: string | null };
export type DepositCheck = "confirmed" | "pending" | "unknown";

const REF_CHARS = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789";
export const newReference = (): string => {
  const b = new Uint8Array(12);
  crypto.getRandomValues(b);
  return `KR-${Array.from(b, (x) => REF_CHARS[x % REF_CHARS.length]).join("")}`;
};

// Starts an online deposit. The amount only creates a PENDING deposit; the balance is credited later, after Paystack confirms the payment.
export async function startDeposit(ctx: Ctx, user: { id: number; email: string }, amountKobo: number, origin: string) {
  const reference = newReference();
  const path = `${C.deposits}/${reference}`;
  await ctx.fs.transaction(async (tx) => {
    const id = await nextNumericId(tx, "deposits");
    tx.write({ type: "set", path, mustNotExist: true, data: { id, userId: user.id, amountKobo, reference, provider: "paystack", status: "pending", createdAt: new Date(), processedAt: null, providerTxId: null } });
  });
  try {
    const res = await paystack<{ authorization_url: string }>(ctx, "/transaction/initialize", {
      method: "POST",
      body: { email: user.email, amount: amountKobo, currency: "NGN", reference, callback_url: `${origin}/payment/return`, metadata: { app: "Klassroot", memberId: user.id, purpose: "Add funds to balance" } },
    });
    if (!res.data?.authorization_url) throw new HttpError(502, "Could not start the payment. Please try again.");
    return { link: res.data.authorization_url, reference };
  } catch (e) {
    await ctx.fs.delete(path).catch(() => undefined); // nothing was charged: remove the unused pending deposit
    throw e;
  }
}

// The ONLY way online deposits turn into balance. It never trusts the browser or the webhook body: it asks Paystack directly,
// then checks the reference, currency and amount. Safe to call many times (webhook + return page): a deposit is credited exactly once,
// because the ledger entry has a fixed ID ("deposit_<reference>") that can only be created once.
export async function confirmDeposit(ctx: Ctx, reference: string, why: string[] = []): Promise<DepositCheck> {
  const path = `${C.deposits}/${reference}`;
  const dep = await ctx.fs.get<DepositDoc>(path);
  if (!dep || dep.data.provider !== "paystack") return "unknown";
  if (dep.data.status === "confirmed") return "confirmed";
  if (dep.data.status !== "pending") return "unknown";

  let tx: PaystackTransaction | null = null;
  try {
    tx = (await paystack<PaystackTransaction>(ctx, `/transaction/verify/${encodeURIComponent(reference)}`)).data;
  } catch (e) {
    // 404 = the customer hasn't started paying yet; anything else is a temporary problem
    if (!(e instanceof HttpError) || e.status !== 404) console.error("deposit verify failed", e);
    why.push(`Paystack check: ${e instanceof Error ? e.message : String(e)}`.slice(0, 200));
    return "pending";
  }
  if (!tx || tx.status !== "success") {
    why.push(`Paystack says the payment is "${tx?.status ?? "unknown"}"`);
    return "pending";
  }
  if (tx.reference !== reference || tx.currency !== "NGN" || Number(tx.amount) < dep.data.amountKobo) {
    console.error("deposit verification mismatch", { reference, status: tx.status, currency: tx.currency, amount: tx.amount });
    why.push(`Paystack reports ${tx.amount} ${tx.currency}, expected at least ${dep.data.amountKobo} NGN (kobo)`);
    return "pending";
  }

  const paid = tx;
  try {
    await ctx.fs.transaction(async (t) => {
      const cur = await t.get<DepositDoc>(path);
      if (!cur || cur.data.status !== "pending") return; // someone else just confirmed it
      await applyLedger(t, [{ userId: cur.data.userId, kind: "deposit", amountKobo: cur.data.amountKobo, note: `Online deposit ${reference}`, provider: "paystack", externalTxId: String(paid.id), onceId: `deposit_${reference}` }]);
      t.write({ type: "update", path, data: { status: "confirmed", processedAt: new Date(), providerTxId: String(paid.id) } });
      t.write(notificationWrite(cur.data.userId, { type: "payment", title: "Deposit received", body: "Your payment was successful and your balance has been updated.", link: "/dashboard" }));
    });
    if (dep.data.amountKobo >= REFERRAL_MIN_DEPOSIT_KOBO) await rewardReferral(ctx, dep.data.userId);
  } catch (e) {
    if (!(e instanceof DuplicateLedgerError) && !(e instanceof Error && /already exists|ALREADY_EXISTS/i.test(e.message))) throw e;
  }
  return "confirmed";
}
