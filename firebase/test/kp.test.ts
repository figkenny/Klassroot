import assert from "node:assert/strict";
import { addDays, lagosDay } from "../../helpers/kpRules";
import { makeCtx } from "../context";
import { kpSummary, lockKp, scoresForDay, settleKpDays } from "../kp";
import { makeFakeFirebase } from "./fakeFirestore";

let passed = 0;
const test = async (name: string, fn: () => Promise<void>) => { await fn(); passed++; console.log(`  ok  ${name}`); };
const run = async () => {
  const fb = await makeFakeFirebase();
  const ctx = makeCtx({ ...fb.env, JWT_SECRET: "s".repeat(32) }, fb.fetchImpl);
  const u = (id: number, name: string, extra: Record<string, unknown> = {}) => fb.seed(`users/${id}`, { id, email: `${name}@x.com`, emailLower: `${name}@x.com`, displayName: name, avatarUrl: null, role: "user", accountType: "worker", suspendedUntil: null, removedAt: null, ...extra });
  u(1, "ada"); u(2, "bola"); u(3, "boss", { role: "admin" });
  const today = lagosDay();
  const yesterday = addDays(today, -1), before = addDays(today, -2), long = addDays(today, -3);
  const at = (day: string, hour: number) => new Date(new Date(`${day}T00:00:00+01:00`).getTime() + hour * 3600_000);
  fb.seed("appSettings/kp_launch_day", { value: before });
  // yesterday: a paid course sale; ada did 3 lessons in a paid course, bola 2 lessons in a free one
  fb.seed("courseEnrollments/10_1", { id: 11, courseId: 10, studentId: 1, priceKobo: 500_000, createdAt: at(yesterday, 9) });
  fb.seed("courseEnrollments/10_2", { id: 12, courseId: 10, studentId: 2, priceKobo: 0, createdAt: at(yesterday, 9) });
  for (let i = 0; i < 3; i++) fb.seed(`lessonProgress/11_${i}`, { enrollmentId: 11, lessonId: i, completedAt: at(yesterday, 10 + i) });
  for (let i = 0; i < 2; i++) fb.seed(`lessonProgress/12_${i}`, { enrollmentId: 12, lessonId: i, completedAt: at(yesterday, 10 + i) });
  // ada has a 30-day lock that began before yesterday
  fb.seed("kpLocks/L1", { userId: 1, amount: 5000, periodDays: 30, lockedAt: at(long, 9), unlockAt: new Date(Date.now() + 20 * 86_400_000) });

  console.log("kp");
  await test("finished days are settled once: no sale gives credibility only, a sale shares points, free learning becomes credibility", async () => {
    const s = await kpSummary(ctx, { id: 1 });
    // yesterday's pool: 400,000; 10% (40,000) is the lock bonus (ada is the only locker); 360,000 is shared 15 : 10
    // ada: 216,000 -> 40% (86,400) credibility, 129,600 spendable. bola: all free -> 144,000 credibility, nothing spendable
    assert.equal(s.balance, 129_600 + 40_000);
    assert.equal(s.credibility.score, 86_400);
    assert.equal(s.locked, 5000);
    assert.equal(s.available, 169_600 - 5000);
    assert.equal(s.supply.issued, 400_000);
    assert.equal((await kpSummary(ctx, { id: 2 })).credibility.score, 144_000);
    assert.equal((await kpSummary(ctx, { id: 2 })).balance, 0);
    assert.equal(s.recent.length, 2);
    assert.equal(s.season.number, 1);
    assert.equal(fb.read(`kpDays/${yesterday}`)!.status, "done");
    assert.equal(fb.read(`kpDays/${before}`)!.noSale, true);
  });
  await test("settling again changes nothing", async () => {
    const before1 = fb.docs.size;
    await settleKpDays(ctx); await settleKpDays(ctx);
    assert.equal(fb.docs.size, before1);
    assert.equal((await kpSummary(ctx, { id: 1 })).balance, 169_600);
  });
  await test("a day left half-settled is finished on the next visit without paying twice", async () => {
    fb.seed(`kpDays/${yesterday}`, { ...fb.read(`kpDays/${yesterday}`)!, status: "settling", claimedAt: new Date(Date.now() - 10 * 60_000) });
    assert.equal((await kpSummary(ctx, { id: 1 })).balance, 169_600);
    assert.equal(fb.read(`kpDays/${yesterday}`)!.status, "done");
  });
  await test("locking: only free points, and locked points can't be spent", async () => {
    await assert.rejects(lockKp(ctx, { id: 1 }, { amount: 10_000_000, days: 7 }), /free points/);
    await lockKp(ctx, { id: 1 }, { amount: 2000, days: 7 });
    const s = await kpSummary(ctx, { id: 1 });
    assert.equal(s.locked, 7000); assert.equal(s.locks.length, 2);
  });
  await test("chat earns credibility points only when the other person writes back; admins don't take part", async () => {
    const m = (id: number, from: number, to: number, body: string, h: number) => fb.seed(`messages/${id}`, { id, senderId: from, recipientId: to, pair: "x", participants: [from, to], body, photoKey: null, videoKey: null, replyToId: null, reactions: [], createdAt: at(long, h), editedAt: null, deletedAt: null, readAt: null });
    m(1, 1, 2, "hello there", 10); m(2, 2, 1, "hi ada", 11); m(3, 1, 3, "hello boss", 12); m(4, 3, 1, "hello", 13); m(5, 2, 1, "ok", 14);
    const sc = await scoresForDay(ctx, long);
    assert.equal(sc.get(1), 2); assert.equal(sc.get(2), 1); assert.equal(sc.has(3), false);
  });
  console.log(`\n${passed} passed`);
};
run().catch((e) => { console.error("FAILED:", e); process.exit(1); });
