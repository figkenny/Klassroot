// Finishes online deposits that were paid at Paystack but never reached the balance.
// For every PENDING deposit it asks Paystack directly; paid ones are credited exactly once (safe to run again and again).
// Prints what it found for each deposit, including the reason when one could not be completed.
//   KEY='<service account json>' PAYSTACK_SECRET_KEY=... npx tsx firebase/migrate/recoverDeposits.ts
import { C } from "../collections";
import { makeCtx } from "../context";
import { confirmDeposit, type DepositDoc } from "../deposits";

async function main() {
  const key = process.env.KEY;
  const paystack = process.env.PAYSTACK_SECRET_KEY;
  if (!key) throw new Error("Set KEY to the service account JSON");
  if (!paystack) throw new Error("The secret PAYSTACK_SECRET_KEY is empty. Add it in GitHub (Settings → Secrets and variables → Actions).");
  const j = JSON.parse(key);
  const ctx = makeCtx({ FIREBASE_PROJECT_ID: j.project_id, FIREBASE_CLIENT_EMAIL: j.client_email, FIREBASE_PRIVATE_KEY: j.private_key, JWT_SECRET: "unused", PAYSTACK_SECRET_KEY: paystack });
  const pending = await ctx.fs.query<DepositDoc>(C.deposits, { where: [["status", "==", "pending"], ["provider", "==", "paystack"]], limit: 500 });
  console.log(`${pending.length} pending online deposit(s)`);
  let credited = 0, waiting = 0, failed = 0;
  for (const d of pending) {
    const ref = d.data.reference;
    const why: string[] = [];
    try {
      const r = await confirmDeposit(ctx, ref, why);
      if (r === "confirmed") { credited++; console.log(`  CREDITED  ${ref}  user ${d.data.userId}  NGN ${(d.data.amountKobo / 100).toLocaleString()}`); }
      else { waiting++; console.log(`  not paid  ${ref}  user ${d.data.userId}  ${why.join("; ") || "no payment found at Paystack"}`); }
    } catch (e) {
      failed++;
      console.log(`  ERROR     ${ref}  user ${d.data.userId}  ${e instanceof Error ? e.message : String(e)}`);
    }
  }
  console.log(`Done: ${credited} credited, ${waiting} not paid (yet), ${failed} errors.`);
  process.exit(failed ? 1 : 0);
}
main().catch((e) => { console.error(e); process.exit(1); });
