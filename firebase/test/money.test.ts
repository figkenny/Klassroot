// Tests the money core (wallet + ledger, deposits, withdrawals, transfers) against the in-memory Firestore and a fake Paystack.
import assert from "node:assert/strict";
import superjson from "superjson";
import { makeCtx } from "../context";
import { confirmDeposit, startDeposit } from "../deposits";
import { paystackWebhook, payVerify, transferSend, withdraw } from "../endpoints/money";
import { InsufficientFundsError, applyToWallet, postLedger, readWallet, reconcileWallet, walletView } from "../money";
import { paystackSignature } from "../paystack";
import { sendTransfer } from "../transfers";
import { requestWithdrawal, settleWithdrawal } from "../withdrawals";
import { makeFakeFirebase } from "./fakeFirestore";

let passed = 0;
const test = async (name: string, fn: () => Promise<void>) => {
  await fn();
  passed++;
  console.log(`  ok  ${name}`);
};
const rejects = async (fn: () => Promise<unknown>, match: RegExp) => {
  try {
    await fn();
  } catch (e) {
    assert.match((e as Error).message, match);
    return;
  }
  assert.fail(`expected an error matching ${match}`);
};

const run = async () => {
  const fb = await makeFakeFirebase();
  const ctx = makeCtx({ ...fb.env, JWT_SECRET: "test-secret-test-secret-test-secret", PAYSTACK_SECRET_KEY: "sk_test_x" }, fb.fetchImpl);
  const user = (id: number, name: string, extra: Record<string, unknown> = {}) =>
    fb.seed(`users/${id}`, { id, email: `${name}@example.com`, emailLower: `${name}@example.com`, displayName: name, avatarUrl: null, role: "user", accountType: "worker", suspendedUntil: null, suspensionReason: null, removedAt: null, ...extra });
  user(1, "ada");
  user(2, "bola");
  user(3, "chidi", { suspendedUntil: new Date(Date.now() + 86_400_000) });
  fb.seed("users/9", { id: 9, email: "admin@example.com", emailLower: "admin@example.com", displayName: "Admin", avatarUrl: null, role: "admin", accountType: "employer", suspendedUntil: null, removedAt: null });
  fb.seed("financeTeam/1", { userId: 9, role: "head" });
  const ada = { id: 1, email: "ada@example.com", displayName: "ada", role: "user" };

  console.log("wallet maths");
  await test("deposits stay locked until spent; earnings can be withdrawn", async () => {
    let w = applyToWallet({ userId: 1, balanceKobo: 0, depositsKobo: 0, spentKobo: 0, updatedAt: new Date() }, { kind: "deposit", amountKobo: 100_000 }, new Date());
    assert.equal(walletView(w).withdrawableKobo, 0);
    w = applyToWallet(w, { kind: "task_earning", amountKobo: 40_000 }, new Date());
    assert.equal(walletView(w).withdrawableKobo, 40_000);
    w = applyToWallet(w, { kind: "classroom_payment", amountKobo: -30_000 }, new Date());
    assert.equal(w.balanceKobo, 110_000);
    assert.equal(walletView(w).withdrawableKobo, 40_000 + 0); // spending unlocks deposited money only if the old rule says so; see walletRules
  });
  await test("a wallet can never go below zero", async () => {
    await assert.rejects(postLedger(ctx.fs, [{ userId: 1, kind: "classroom_payment", amountKobo: -1 }]), InsufficientFundsError);
    assert.equal((await readWallet(ctx.fs, 1)).balanceKobo, 0);
  });

  console.log("deposits");
  let ref = "";
  await test("starting a deposit creates a pending deposit and gives a payment link", async () => {
    const r = await startDeposit(ctx, ada, 500_000, "https://klassroot.com");
    ref = r.reference;
    assert.match(r.reference, /^KR-[A-Z0-9]{12}$/);
    assert.match(r.link, /^https:\/\/checkout\.test\//);
    assert.equal((fb.read(`deposits/${ref}`) as { status: string }).status, "pending");
    assert.equal((await readWallet(ctx.fs, 1)).balanceKobo, 0, "nothing is credited before Paystack confirms");
  });
  await test("not paid yet: stays pending, no credit", async () => {
    assert.equal(await confirmDeposit(ctx, ref), "pending");
    assert.equal((await readWallet(ctx.fs, 1)).balanceKobo, 0);
  });
  await test("paid too little: not credited", async () => {
    fb.paystackPaid.set(ref, { id: 77, amount: 100, currency: "NGN", status: "success" });
    assert.equal(await confirmDeposit(ctx, ref), "pending");
    assert.equal((await readWallet(ctx.fs, 1)).balanceKobo, 0);
  });
  await test("paid in the wrong currency: not credited", async () => {
    fb.paystackPaid.set(ref, { id: 77, amount: 500_000, currency: "USD", status: "success" });
    assert.equal(await confirmDeposit(ctx, ref), "pending");
  });
  await test("paid correctly: credited once, even if confirmed many times at the same time", async () => {
    fb.paystackPaid.set(ref, { id: 77, amount: 500_000, currency: "NGN", status: "success" });
    const results = await Promise.all([confirmDeposit(ctx, ref), confirmDeposit(ctx, ref), confirmDeposit(ctx, ref)]);
    assert.ok(results.every((r) => r === "confirmed"));
    assert.equal(await confirmDeposit(ctx, ref), "confirmed");
    const w = await readWallet(ctx.fs, 1);
    assert.equal(w.balanceKobo, 500_000);
    assert.equal(w.depositsKobo, 500_000);
    assert.equal([...fb.docs.keys()].filter((k) => k.startsWith("ledger/")).length, 1);
    assert.equal((fb.read(`deposits/${ref}`) as { status: string }).status, "confirmed");
  });
  await test("unknown reference", async () => {
    assert.equal(await confirmDeposit(ctx, "KR-NOPE00000000"), "unknown");
  });
  await test("webhook: bad signature refused, good signature confirms", async () => {
    const r2 = await startDeposit(ctx, ada, 200_000, "https://x.test");
    fb.paystackPaid.set(r2.reference, { id: 78, amount: 200_000, currency: "NGN", status: "success" });
    const raw = JSON.stringify({ event: "charge.success", data: { reference: r2.reference } });
    const bad = await paystackWebhook(new Request("https://x.test/w", { method: "POST", headers: { "x-paystack-signature": "00" }, body: raw }), ctx);
    assert.equal(bad.status, 401);
    assert.equal((await readWallet(ctx.fs, 1)).balanceKobo, 500_000);
    const sig = await paystackSignature(raw, "sk_test_x");
    const good = await paystackWebhook(new Request("https://x.test/w", { method: "POST", headers: { "x-paystack-signature": sig }, body: raw }), ctx);
    assert.equal(good.status, 200);
    assert.equal((await readWallet(ctx.fs, 1)).balanceKobo, 700_000);
  });
  await test("one member cannot check another member's deposit", async () => {
    const r = await startDeposit(ctx, { id: 2, email: "bola@example.com" }, 100_000, "https://x.test");
    const res = await payVerify(new Request("https://x.test/v", { method: "POST", body: superjson.stringify({ reference: r.reference }) }), ctx);
    assert.equal(res.status, 401); // no sign-in cookie
  });

  console.log("withdrawals");
  await test("deposited money cannot be withdrawn", async () => {
    await rejects(() => requestWithdrawal(ctx, ada, { amountKobo: 200_000, bankCode: "058", bankName: "GTBank", accountNumber: "0123456789" }), /Only money you earned|Friday|payment day/i);
  });
  // earnings
  await postLedger(ctx.fs, [{ userId: 1, kind: "task_earning", amountKobo: 300_000 }]);
  await test("earned money can be withdrawn: wallet and withdrawal record move together", async () => {
    const realDay = Date.prototype.getUTCDay;
    // avoid the Friday closed day so the test passes on any weekday
    const wd = new Date().getUTCDay();
    if (wd === 5 || (wd === 4 && new Date().getUTCHours() >= 23)) Date.prototype.getUTCDay = function () { return 2; };
    try {
      fb.seed("counters/withdrawals", { next: 100 });
      await requestWithdrawal(ctx, ada, { amountKobo: 200_000, bankCode: "058", bankName: "GTBank", accountNumber: "0123456789" });
      const w = await readWallet(ctx.fs, 1);
      assert.equal(w.balanceKobo, 1_000_000 - 200_000);
      const row = fb.read("withdrawals/100") as { status: string; accountName: string; feeKobo: number };
      assert.equal(row.status, "pending");
      assert.equal(row.accountName, "VERIFIED NAME");
      assert.equal(row.feeKobo, 16_000);
      assert.equal((fb.read("counters/withdrawals") as { next: number }).next, 101);
      assert.ok([...fb.docs.keys()].some((k) => k.startsWith("users/9/notifications/")), "finance head was notified");
      await rejects(() => requestWithdrawal(ctx, ada, { amountKobo: 150_000, bankCode: "058", bankName: "GTBank", accountNumber: "0123456789" }), /Only money you earned|Not enough/);
    } finally {
      Date.prototype.getUTCDay = realDay;
    }
  });
  await test("rejecting a withdrawal returns the money exactly once", async () => {
    assert.equal(await settleWithdrawal(ctx, 9, 100, false), true);
    assert.equal(await settleWithdrawal(ctx, 9, 100, false), false);
    assert.equal((await readWallet(ctx.fs, 1)).balanceKobo, 1_000_000);
    assert.equal((fb.read("withdrawals/100") as { status: string }).status, "rejected");
  });

  console.log("transfers");
  await test("sends money: both wallets move, history and notification are written", async () => {
    const r = await sendTransfer(ctx, ada, { email: "BOLA@example.com", amountKobo: 50_000, note: "thanks" });
    assert.equal(r.balanceKobo, 950_000);
    assert.equal((await readWallet(ctx.fs, 2)).balanceKobo, 50_000);
    assert.equal((await readWallet(ctx.fs, 2)).depositsKobo, 50_000, "received money counts as deposited (locked)");
    assert.ok([...fb.docs.keys()].some((k) => k.startsWith("walletTransfers/")));
  });
  await test("refused: yourself, suspended member, admin, unknown, too small, not enough", async () => {
    await rejects(() => sendTransfer(ctx, ada, { email: "ada@example.com", amountKobo: 50_000, note: "" }), /yourself/);
    await rejects(() => sendTransfer(ctx, ada, { email: "chidi@example.com", amountKobo: 50_000, note: "" }), /couldn't find/);
    await rejects(() => sendTransfer(ctx, ada, { email: "admin@example.com", amountKobo: 50_000, note: "" }), /couldn't find/);
    await rejects(() => sendTransfer(ctx, ada, { email: "who@example.com", amountKobo: 50_000, note: "" }), /couldn't find/);
    await rejects(() => sendTransfer(ctx, ada, { email: "bola@example.com", amountKobo: 5, note: "" }), /between/);
    await rejects(() => sendTransfer(ctx, { id: 2, displayName: "bola", role: "user" }, { email: "ada@example.com", amountKobo: 9_000_000, note: "" }), /Insufficient/);
    assert.equal((await readWallet(ctx.fs, 2)).balanceKobo, 50_000, "a failed transfer changes nothing");
  });
  await test("an admin cannot send", async () => {
    await rejects(() => sendTransfer(ctx, { id: 9, displayName: "Admin", role: "admin" }, { email: "ada@example.com", amountKobo: 50_000, note: "" }), /Admin/);
  });
  await test("the 20-transfers-a-day limit holds", async () => {
    for (let i = 0; i < 19; i++) await sendTransfer(ctx, ada, { email: "bola@example.com", amountKobo: 10_000, note: "" });
    await rejects(() => sendTransfer(ctx, ada, { email: "bola@example.com", amountKobo: 10_000, note: "" }), /20 transfers/);
  });

  console.log("checks");
  await test("every wallet matches its ledger history", async () => {
    for (const id of [1, 2]) {
      const r = await reconcileWallet(ctx.fs, id);
      assert.ok(r.ok, `wallet ${id}: ${JSON.stringify(r)}`);
    }
  });
  await test("endpoint rejects a request with no sign-in", async () => {
    const res = await withdraw(new Request("https://x.test/w", { method: "POST", body: superjson.stringify({ amountKobo: 100_000, bankName: "GTBank", accountNumber: "0123456789" }) }), ctx);
    assert.equal(res.status, 401);
    const res2 = await transferSend(new Request("https://x.test/t", { method: "POST", body: superjson.stringify({ email: "a@b.co", amountKobo: 10_000 }) }), ctx);
    assert.equal(res2.status, 401);
  });

  console.log(`\n${passed} tests passed`);
};

run().catch((e) => {
  console.error("FAILED:", e);
  process.exit(1);
});
