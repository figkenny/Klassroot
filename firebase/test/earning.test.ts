import assert from "node:assert/strict";
import { isPaymentDay } from "../../helpers/paymentDay";
import { payoutMethods, requestAltWithdrawal } from "../altPayout";
import { makeCtx } from "../context";
import * as earning from "../endpoints/earning";
import { postLedger, readWallet } from "../money";
import { makeFakeFirebase } from "./fakeFirestore";

let passed = 0;
const test = async (name: string, fn: () => Promise<void>) => { await fn(); passed++; console.log(`  ok  ${name}`); };
const run = async () => {
  const fb = await makeFakeFirebase();
  const ctx = makeCtx({ ...fb.env, JWT_SECRET: "s".repeat(32) }, fb.fetchImpl);
  fb.seed("users/1", { id: 1, email: "w@x.com", emailLower: "w@x.com", displayName: "Wale", role: "user", accountType: "worker", removedAt: null, suspendedUntil: null });
  const w = { id: 1, displayName: "Wale" };
  console.log("earning");
  await test("no methods until the admin sets a rate and switches one on", async () => {
    assert.deepEqual(await payoutMethods(ctx), { methods: [], nairaPerUsd: null });
    fb.seed("appSettings/usd_ngn_rate", { key: "usd_ngn_rate", value: "1500" });
    fb.seed("appSettings/payout_paypal_enabled", { key: "payout_paypal_enabled", value: "1" });
    fb.seed("appSettings/payout_paypal_fee_usd", { key: "payout_paypal_fee_usd", value: "1" });
    const m = await payoutMethods(ctx);
    assert.equal(m.methods.length, 1);
    assert.equal(m.methods[0].feeUsd, 1);
    assert.equal(m.nairaPerUsd, 1500);
  });
  if (isPaymentDay()) { console.log("  (skipped withdrawal tests: today is the payment day)"); return; }
  await test("PayPal withdrawal sets the money aside; only earned money counts", async () => {
    await postLedger(ctx.fs, [{ userId: 1, kind: "deposit", amountKobo: 5_000_000 }]);
    await assert.rejects(requestAltWithdrawal(ctx, w, { method: "paypal", amountKobo: 2_000_000, destination: "wale@pay.com" }), /Only money you earned/);
    await postLedger(ctx.fs, [{ userId: 1, kind: "job_earning", amountKobo: 3_000_000 }]);
    await assert.rejects(requestAltWithdrawal(ctx, w, { method: "paypal", amountKobo: 2_000_000, destination: "nope" }), /PayPal account/);
    await assert.rejects(requestAltWithdrawal(ctx, w, { method: "usdt", amountKobo: 2_000_000, destination: "x".repeat(20), network: "TRC20" }), /aren't available/);
    const r = await requestAltWithdrawal(ctx, w, { method: "paypal", amountKobo: 2_000_000, destination: "Wale@Pay.com" });
    assert.ok(r.payoutUsd > 0 && r.payoutUsd < 20_000 / 1500);
    assert.equal((await readWallet(ctx.fs, 1)).balanceKobo, 6_000_000);
    const h = await (await earning.workerHistory(new Request("https://x"), ctx)).status; // unauthenticated
    assert.equal(h, 401);
  });
  await test("a big withdrawal to a brand-new destination is held for 24 hours", async () => {
    await postLedger(ctx.fs, [{ userId: 1, kind: "job_earning", amountKobo: 10_000_000 }]);
    await assert.rejects(requestAltWithdrawal(ctx, w, { method: "paypal", amountKobo: 6_000_000, destination: "new@pay.com" }), /24 hours/);
  });
};
run().then(() => console.log(`\n${passed} passed`)).catch((e) => { console.error(e); process.exit(1); });
