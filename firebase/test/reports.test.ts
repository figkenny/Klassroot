import assert from "node:assert/strict";
import { makeCtx } from "../context";
import { postLedger } from "../money";
import { incomeSummary, myReferrals, referralNetwork, spendingSummary, tutorRecruits } from "../reports";
import { makeFakeFirebase } from "./fakeFirestore";

let passed = 0;
const test = async (name: string, fn: () => Promise<void>) => { await fn(); passed++; console.log(`  ok  ${name}`); };
const run = async () => {
  const fb = await makeFakeFirebase();
  const ctx = makeCtx({ ...fb.env, JWT_SECRET: "x".repeat(32) }, fb.fetchImpl);
  const u = (id: number, name: string, extra: Record<string, unknown> = {}) =>
    fb.seed(`users/${id}`, { id, email: `${name}@x.com`, emailLower: `${name}@x.com`, displayName: name, avatarUrl: null, role: "user", accountType: "worker", suspendedUntil: null, suspensionReason: null, removedAt: null, ...extra });
  u(1, "ada"); u(2, "bola"); u(3, "chidi");
  await postLedger(ctx.fs, [{ userId: 1, kind: "task_earning", amountKobo: 50_000 }, { userId: 1, kind: "classroom_earning", amountKobo: 30_000 }, { userId: 1, kind: "deposit", amountKobo: 100_000 }, { userId: 1, kind: "classroom_payment", amountKobo: -20_000 }, { userId: 1, kind: "refund", amountKobo: 5_000 }]);

  console.log("reports");
  await test("income adds up each source, today and this month", async () => {
    const r = await incomeSummary(ctx, 1);
    assert.equal(r.allKobo, 80_000);
    assert.equal(r.todayKobo, 80_000);
    assert.equal(r.monthKobo, 80_000);
    assert.deepEqual(r.sources.map((s) => s.kind).sort(), ["classroom_earning", "task_earning"]);
    assert.equal(r.recent.length, 2);
  });
  await test("spending adds up what was paid (plain refund entries have no category, as in the old app)", async () => {
    const r = await spendingSummary(ctx, 1);
    assert.equal(r.allKobo, 20_000);
  });
  await test("invites: rewards, network roles and recruiter commissions", async () => {
    fb.seed("referrals/2", { referrerId: 1, referredId: 2, status: "rewarded", rewardKobo: 10_000, createdAt: new Date(2000) });
    fb.seed("referrals/3", { referrerId: 1, referredId: 3, status: "pending", rewardKobo: 0, createdAt: new Date(1000) });
    fb.seed("tutorApplications/3", { userId: 3, status: "approved", grandfathered: true });
    fb.seed("tutorRecruitCommissions/class_1_enrol", { recruiterId: 1, tutorId: 3, status: "paid", commissionKobo: 1500 });
    fb.seed("tutorRecruitCommissions/class_2_enrol", { recruiterId: 1, tutorId: 3, status: "reversed", commissionKobo: 900 });
    const mine = await myReferrals(ctx, 1);
    assert.equal(mine.totalEarnedKobo, 10_000);
    assert.equal(mine.items.length, 2);
    const net = await referralNetwork(ctx, { id: 1, role: "user" });
    assert.equal(net.counts.total, 2);
    assert.ok(net.invitees.some((i) => i.role === "tutor"));
    const tr = await tutorRecruits(ctx, 1);
    assert.equal(tr.totalKobo, 1500);
    assert.equal(tr.items[0].stage, "tutor");
    assert.equal(tr.items[0].sales, 1);
  });
  console.log(`\n${passed} tests passed`);
};
run().catch((e) => { console.error("FAILED:", e); process.exit(1); });
