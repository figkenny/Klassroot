import assert from "node:assert/strict";
import { makeCtx } from "../context";
import { enrollInClass, enrollInCourse } from "../enrollment";
import { payWithdrawals } from "../finance";
import { postLedger, readWallet, reconcileWallet } from "../money";
import { decideRefund, myRefunds, requestRefund } from "../refunds";
import { buyVouchers, cancelVoucher, cashoutVoucherMoney, myVouchers, redeemVoucher } from "../vouchers";
import { requestWithdrawal } from "../withdrawals";
import { makeFakeFirebase } from "./fakeFirestore";

let passed = 0;
const test = async (name: string, fn: () => Promise<void>) => { await fn(); passed++; console.log(`  ok  ${name}`); };
const rejects = async (fn: () => Promise<unknown>, match: RegExp) => {
  try { await fn(); } catch (e) { assert.match((e as Error).message, match); return; }
  assert.fail(`expected an error matching ${match}`);
};

const run = async () => {
  const fb = await makeFakeFirebase();
  const ctx = makeCtx({ ...fb.env, JWT_SECRET: "x".repeat(32), PAYSTACK_SECRET_KEY: "sk" }, fb.fetchImpl);
  const u = (id: number, name: string, extra: Record<string, unknown> = {}) =>
    fb.seed(`users/${id}`, { id, email: `${name}@x.com`, emailLower: `${name}@x.com`, displayName: name, avatarUrl: null, role: "user", accountType: "worker", suspendedUntil: null, suspensionReason: null, removedAt: null, ...extra });
  u(1, "buyer"); u(2, "friend"); u(3, "tutor"); u(4, "admin", { role: "admin" }); u(5, "finance");
  fb.seed("financeTeam/5", { userId: 5, role: "head" });
  const bal = async (id: number) => (await readWallet(ctx.fs, id)).balanceKobo;
  const buyer = { id: 1, displayName: "buyer", role: "user" };
  const friend = { id: 2, displayName: "friend", role: "user" };
  await postLedger(ctx.fs, [{ userId: 1, kind: "deposit", amountKobo: 2_000_000 }]);

  console.log("gift vouchers");
  let code = "", voucherId = 0;
  await test("buying takes the amount plus the 5% fee and creates a unique code", async () => {
    const r = await buyVouchers(ctx, buyer, { amountKobo: 100_000, quantity: 2, message: "hi", recipientName: "Bola" });
    assert.equal(r.vouchers.length, 2);
    assert.notEqual(r.vouchers[0].code, r.vouchers[1].code);
    assert.equal(r.balanceKobo, 2_000_000 - 2 * 105_000);
    code = r.vouchers[0].code; voucherId = r.vouchers[0].id;
    assert.match(code, /^KLAS-[A-Z0-9]{4}-[A-Z0-9]{4}-[A-Z0-9]{4}$/);
  });
  await test("not enough money, admin accounts and bad amounts are refused", async () => {
    await rejects(() => buyVouchers(ctx, { id: 5, role: "user" }, { amountKobo: 100_000, quantity: 1, message: "", recipientName: "" }), /Insufficient Balance/);
    await rejects(() => buyVouchers(ctx, { id: 4, role: "admin" }, { amountKobo: 100_000, quantity: 1, message: "", recipientName: "" }), /Admin/);
    await rejects(() => buyVouchers(ctx, buyer, { amountKobo: 5, quantity: 1, message: "", recipientName: "" }), /between/);
  });
  await test("the buyer cannot redeem their own code; a wrong code is counted and eventually blocked", async () => {
    await rejects(() => redeemVoucher(ctx, buyer, code), /You bought this voucher/);
    for (let i = 0; i < 8; i++) await rejects(() => redeemVoucher(ctx, friend, "KLAS-AAAA-BBBB-CCCC"), /isn't valid/);
    await rejects(() => redeemVoucher(ctx, friend, "KLAS-AAAA-BBBB-CCCC"), /Too many wrong codes/);
    for (const k of [...fb.docs.keys()]) if (k.startsWith("voucherAttempts/")) fb.docs.delete(k);
  });
  await test("a friend redeems (any typing style) once; the code then stops working", async () => {
    const typed = code.toLowerCase().replace(/-/g, " ");
    const r = await redeemVoucher(ctx, friend, typed);
    assert.deepEqual([r.amountKobo, r.balanceKobo, r.fromName], [100_000, 100_000, "buyer"]);
    await rejects(() => redeemVoucher(ctx, friend, code), /already been used/);
    await rejects(() => cancelVoucher(ctx, 1, voucherId), /already used/);
  });
  await test("cancelling an unused voucher returns its value but not the fee", async () => {
    const before = await bal(1);
    const mine = await myVouchers(ctx, 1);
    const other = mine.bought.find((v) => v.status === "active")!;
    assert.equal((await cancelVoucher(ctx, 1, other.id)).refundedKobo, 100_000);
    assert.equal(await bal(1) - before, 100_000);
    await rejects(() => cancelVoucher(ctx, 1, other.id), /already cancelled/);
    await rejects(() => redeemVoucher(ctx, friend, other.code), /cancelled/);
  });
  await test("gift money can be cashed out at a 30% fee, only up to what was redeemed, and becomes withdrawable", async () => {
    assert.equal((await myVouchers(ctx, 2)).cashableKobo, 100_000);
    await rejects(() => cashoutVoucherMoney(ctx, friend, 150_000), /up to ₦1,000/);
    const r = await cashoutVoucherMoney(ctx, friend, 100_000);
    assert.deepEqual([r.feeKobo, r.netKobo], [30_000, 70_000]);
    assert.equal(await bal(2), 70_000);
    assert.equal((await myVouchers(ctx, 2)).cashableKobo, 0);
    await rejects(() => cashoutVoucherMoney(ctx, friend, 20_000), /no gift voucher money/);
  });

  console.log("finance payouts");
  await test("the Head of Finance pays or rejects; others cannot; repeating does nothing", async () => {
    await postLedger(ctx.fs, [{ userId: 3, kind: "task_earning", amountKobo: 500_000 }]);
    fb.seed("counters/withdrawals", { next: 1 });
    const realDay = Date.prototype.getUTCDay;
    if (new Date().getUTCDay() === 5) Date.prototype.getUTCDay = () => 2;
    try { await requestWithdrawal(ctx, { id: 3, displayName: "tutor" }, { amountKobo: 200_000, bankCode: "058", bankName: "GTB", accountNumber: "0123456789" }); } finally { Date.prototype.getUTCDay = realDay; }
    await rejects(() => payWithdrawals(ctx, { id: 3, role: "user" }, { ids: [1], approve: true }), /Finance Department/);
    await rejects(() => payWithdrawals(ctx, { id: 2, role: "user" }, { ids: [1], approve: true }), /Finance Department/);
    assert.deepEqual(await payWithdrawals(ctx, { id: 5, role: "user" }, { ids: [1, 1, 99], approve: false }), { done: 1, skipped: 1 });
    assert.deepEqual(await payWithdrawals(ctx, { id: 5, role: "user" }, { ids: [1], approve: false }), { done: 0, skipped: 1 });
    assert.equal(await bal(3), 500_000);
  });

  console.log("refunds");
  const future = new Date(Date.now() + 5 * 86_400_000);
  fb.seed("classrooms/10", { id: 10, tutorId: 3, title: "Maths", priceKobo: 100_000, capacity: 0, status: "published", enrollUntil: future, startsAt: future, enrolledCount: 0 });
  await test("a student asks for a refund; an admin approves; everything is reversed exactly", async () => {
    await enrollInClass(ctx, buyer, { classId: 10 });
    const studentAfterBuy = await bal(1), tutorAfterBuy = await bal(3);
    await requestRefund(ctx, buyer, { kind: "class", targetId: 10, reason: "I can no longer attend" });
    await rejects(() => requestRefund(ctx, buyer, { kind: "class", targetId: 10, reason: "I can no longer attend" }), /already asked/);
    assert.equal((await myRefunds(ctx, 1))[0].status, "pending");
    await decideRefund(ctx, 4, { id: 1, approve: true, note: "" });
    assert.equal(await bal(1), studentAfterBuy + 100_000);
    assert.equal(await bal(3), tutorAfterBuy - 75_000);
    assert.equal(fb.has("classEnrollments/10_1"), false);
    assert.equal((fb.read("classrooms/10") as { enrolledCount: number }).enrolledCount, 0);
    await rejects(() => decideRefund(ctx, 4, { id: 1, approve: true }), /already decided/);
    await enrollInClass(ctx, buyer, { classId: 10 });
    await requestRefund(ctx, buyer, { kind: "class", targetId: 10, reason: "asking again later on" });
  });
  await test("the tutor's balance may go negative after a refund of money they already withdrew", async () => {
    await postLedger(ctx.fs, [{ userId: 3, kind: "withdrawal", amountKobo: -(await bal(3)) }]);
    await decideRefund(ctx, 4, { id: 2, approve: true });
    assert.equal(await bal(3), -75_000);
  });
  await test("a course refund is refused after the exam fee is paid", async () => {
    fb.seed("courses/20", { id: 20, title: "Algebra", priceKobo: 100_000, status: "published", creatorId: 3, examFeeKobo: 0, certificateFeeKobo: 0 });
    await postLedger(ctx.fs, [{ userId: 1, kind: "deposit", amountKobo: 500_000 }]);
    await enrollInCourse(ctx, buyer, { courseId: 20 });
    fb.seed("courseEnrollments/20_1", { ...(fb.read("courseEnrollments/20_1") as object), examPaid: true });
    await rejects(() => requestRefund(ctx, buyer, { kind: "course", targetId: 20, reason: "changed my mind about it" }), /Course refunds/);
  });

  console.log("totals");
  await test("every wallet still equals its ledger history", async () => {
    for (const id of [1, 2, 3]) assert.ok((await reconcileWallet(ctx.fs, id)).ok, `wallet ${id}`);
  });
  console.log(`\n${passed} tests passed`);
};
run().catch((e) => { console.error("FAILED:", e); process.exit(1); });
