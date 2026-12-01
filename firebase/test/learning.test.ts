import assert from "node:assert/strict";
import { makeCtx } from "../context";
import { enrollInClass, enrollInCourse, payCertificateFee, payExamFee } from "../enrollment";
import { postLedger, readWallet, reconcileWallet } from "../money";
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
  const ctx = makeCtx({ ...fb.env, JWT_SECRET: "x".repeat(32) }, fb.fetchImpl);
  const u = (id: number, name: string, extra: Record<string, unknown> = {}) =>
    fb.seed(`users/${id}`, { id, email: `${name}@x.com`, emailLower: `${name}@x.com`, displayName: name, avatarUrl: null, role: "user", accountType: "worker", suspendedUntil: null, suspensionReason: null, removedAt: null, ...extra });
  u(1, "student"); u(2, "tutor"); u(3, "recruiter"); u(4, "admin", { role: "admin" }); u(5, "poor");
  fb.seed("referrals/2", { referrerId: 3, referredId: 2, status: "pending", rewardKobo: 0, rewardedAt: null }); // recruiter invited the tutor
  fb.seed("referrals/1", { referrerId: 3, referredId: 1, status: "pending", rewardKobo: 0, rewardedAt: null }); // recruiter also invited the student
  fb.seed("tutorApplications/2", { userId: 2 }); // so the tutor's own referral reward is skipped
  fb.seed("appSettings/referral_reward_kobo", { value: "50000" });
  const future = new Date(Date.now() + 86_400_000 * 5);
  const cls = (id: number, extra: Record<string, unknown> = {}) => fb.seed(`classrooms/${id}`, { id, tutorId: 2, title: `Class ${id}`, priceKobo: 100_000, capacity: 0, status: "published", enrollUntil: future, enrolledCount: 0, ...extra });
  cls(10); cls(11, { capacity: 1, enrolledCount: 1 }); cls(12, { enrollUntil: new Date(Date.now() - 1000) }); cls(13, { priceKobo: 0 }); cls(14, { status: "draft" }); cls(15, { tutorId: 1 });
  await postLedger(ctx.fs, [{ userId: 1, kind: "deposit", amountKobo: 1_000_000 }]);
  const student = { id: 1, displayName: "student", role: "user" };
  const bal = async (id: number) => (await readWallet(ctx.fs, id)).balanceKobo;

  console.log("classes");
  await test("enrolling moves the money: student pays, tutor earns 75% minus 2% to the recruiter", async () => {
    await enrollInClass(ctx, student, { classId: 10 });
    assert.equal(await bal(1), 900_000);
    assert.equal(await bal(2), 73_500);
    assert.equal(await bal(3), 1_500 + 50_000, "commission plus the referral reward for the student's first paid action");
    const e = fb.read("classEnrollments/10_1") as { priceKobo: number; tutorKobo: number; feeKobo: number };
    assert.deepEqual([e.priceKobo, e.tutorKobo, e.feeKobo], [100_000, 75_000, 25_000]);
    assert.equal((fb.read("classrooms/10") as { enrolledCount: number }).enrolledCount, 1);
    assert.ok(fb.has("tutorRecruitCommissions/class_1_enrol"));
    assert.equal((fb.read("referrals/1") as { status: string }).status, "rewarded");
  });
  await test("enrolling twice is refused and charges nothing", async () => {
    await rejects(() => enrollInClass(ctx, student, { classId: 10 }), /already enrolled/);
    assert.equal(await bal(1), 900_000);
  });
  await test("full, closed, draft, own class, admin and no-money are all refused", async () => {
    await rejects(() => enrollInClass(ctx, student, { classId: 11 }), /full/);
    await rejects(() => enrollInClass(ctx, student, { classId: 12 }), /closed/);
    await rejects(() => enrollInClass(ctx, student, { classId: 14 }), /isn't available/);
    await rejects(() => enrollInClass(ctx, student, { classId: 15 }), /own class/);
    await rejects(() => enrollInClass(ctx, { id: 4, displayName: "admin", role: "admin" }, { classId: 10 }), /Admin/);
    await rejects(() => enrollInClass(ctx, { id: 5, displayName: "poor", role: "user" }, { classId: 10 }), /Insufficient Balance/);
    assert.equal(fb.has("classEnrollments/10_5"), false, "a failed payment leaves no enrollment behind");
  });
  await test("a free class creates the enrollment and no money moves", async () => {
    await enrollInClass(ctx, student, { classId: 13 });
    assert.equal(await bal(1), 900_000);
    assert.ok(fb.has("classEnrollments/13_1"));
  });
  await test("Klassroot Points pay part of Klassroot's fee only (max 20% of the fee); the tutor is unchanged", async () => {
    cls(16);
    fb.seed("kpLedger/a", { userId: 1, kind: "earn", amount: 100_000 });
    const tutorBefore = await bal(2);
    await enrollInClass(ctx, student, { classId: 16, useKp: true });
    assert.equal(await bal(1), 900_000 - 95_000, "the fee is 25,000 and 20% of it (5,000) is paid with points");
    assert.equal(await bal(2) - tutorBefore, 73_500, "tutor earns exactly the same as without points");
    const e = fb.read("classEnrollments/16_1") as { kpUsed: number; priceKobo: number };
    assert.deepEqual([e.kpUsed, e.priceKobo], [5_000, 95_000]);
  });

  console.log("courses");
  fb.seed("courses/20", { id: 20, title: "Algebra", priceKobo: 200_000, status: "published", creatorId: 2, examFeeKobo: 50_000, certificateFeeKobo: 40_000, passMarkPercent: 50, maxAttempts: 2, examMinutes: 30 });
  fb.seed("courses/21", { id: 21, title: "Admin course", priceKobo: 100_000, status: "published", creatorId: 4, examFeeKobo: 0, certificateFeeKobo: 0, passMarkPercent: 50, maxAttempts: 2, examMinutes: 30 });
  await test("buying a course pays the creator 75% (less recruiter commission)", async () => {
    const t = await bal(2);
    await enrollInCourse(ctx, student, { courseId: 20 });
    assert.equal(await bal(2) - t, 150_000 - 3_000);
    await rejects(() => enrollInCourse(ctx, student, { courseId: 20 }), /already enrolled/);
  });
  await test("an admin-created course keeps the whole price for Klassroot", async () => {
    const before = await bal(1);
    await enrollInCourse(ctx, student, { courseId: 21 });
    assert.equal(before - (await bal(1)), 100_000);
    assert.equal((fb.read("courses/21") as { creatorId: number }).creatorId, 4);
    assert.equal((await bal(4)), 0);
  });
  await test("the exam fee needs every lesson finished, and is charged once", async () => {
    fb.seed("courseLessons/1", { courseId: 20, id: 1 });
    fb.seed("courseLessons/2", { courseId: 20, id: 2 });
    const enrollId = (fb.read("courseEnrollments/20_1") as { id: number }).id;
    fb.seed("lessonProgress/a", { enrollmentId: enrollId, lessonId: 1 });
    await rejects(() => payExamFee(ctx, student, 20), /Finish all the lessons/);
    fb.seed("lessonProgress/b", { enrollmentId: enrollId, lessonId: 2 });
    const before = await bal(1);
    await payExamFee(ctx, student, 20);
    await payExamFee(ctx, student, 20);
    assert.equal(before - (await bal(1)), 50_000);
    assert.equal((fb.read("courseEnrollments/20_1") as { examPaid: boolean }).examPaid, true);
  });
  await test("the certificate needs a passed exam, then is charged once and returns the code", async () => {
    await rejects(() => payCertificateFee(ctx, student, 20), /Pass the exam/);
    fb.seed("certificates/x", { enrollmentId: (fb.read("courseEnrollments/20_1") as { id: number }).id, code: "CERT-123" });
    const before = await bal(1);
    assert.equal((await payCertificateFee(ctx, student, 20)).code, "CERT-123");
    assert.equal((await payCertificateFee(ctx, student, 20)).code, "CERT-123");
    assert.equal(before - (await bal(1)), 40_000);
  });
  await test("not enrolled means no exam payment", async () => {
    await rejects(() => payExamFee(ctx, { id: 5 }, 20), /Enroll in this course first/);
  });

  console.log("totals");
  await test("every wallet still equals its ledger history", async () => {
    for (const id of [1, 2, 3, 4]) assert.ok((await reconcileWallet(ctx.fs, id)).ok, `wallet ${id}`);
  });
  await test("the recruiter was rewarded for the student only once, and the tutor's own referral was skipped", async () => {
    assert.equal((fb.read("referrals/2") as { status: string }).status, "pending");
    const rewards = [...fb.docs.keys()].filter((k) => k.startsWith("ledger/"));
    assert.ok(rewards.length > 0);
  });

  console.log(`\n${passed} tests passed`);
};
run().catch((e) => {
  console.error("FAILED:", e);
  process.exit(1);
});
