import assert from "node:assert/strict";
import { makeCtx } from "../context";
import { adminTutors, decideTutor, grantTutor, setTutorFee, tutorRecruits } from "../adminTutors";
import { makeFakeFirebase } from "./fakeFirestore";

let passed = 0;
const test = async (name: string, fn: () => Promise<void>) => { await fn(); passed++; console.log(`  ok  ${name}`); };
const run = async () => {
  const fb = await makeFakeFirebase();
  const ctx = makeCtx({ ...fb.env, JWT_SECRET: "s".repeat(32) }, fb.fetchImpl);
  const u = (id: number, name: string, extra: Record<string, unknown> = {}) => fb.seed(`users/${id}`, { id, email: `${name}@x.com`, emailLower: `${name}@x.com`, displayName: name, avatarUrl: null, role: "user", accountType: "worker", suspendedUntil: null, removedAt: null, ...extra });
  u(1, "ada"); u(2, "bola"); u(3, "boss", { role: "admin" }); u(4, "chi"); u(5, "dayo", { suspendedUntil: new Date(Date.now() + 86400_000) });
  const admin = { id: 3 };
  const app = (id: number, userId: number, extra: Record<string, unknown> = {}) => fb.seed(`tutorApplications/${userId}`, { id, userId, headline: "Maths", bio: "b", subjects: "Maths", experienceYears: 3, qualifications: null, cvKey: "cv/1/a.pdf", cvName: "a.pdf", status: "pending", adminNote: null, createdAt: new Date(), aiDecision: null, aiNote: null, aiReviewedAt: null, grandfathered: false, trainingPassedAt: null, feePaidAt: null, feeOverrideKobo: null, ...extra });
  app(1, 1, { status: "approved", trainingPassedAt: new Date() }); app(2, 2); app(3, 5, { status: "approved", grandfathered: true, cvKey: "admin-granted" });
  console.log("admin tutors");

  await test("applications list: waiting first, stage, account state, CV link only for real files", async () => {
    const r = await adminTutors(ctx);
    assert.deepEqual(r.items.map((i) => i.id), [2, 3, 1]);
    const a = r.items.find((i) => i.id === 1)!;
    assert.equal(a.stage, "fee"); assert.match(a.cvUrl!, /files\/get/); assert.equal(a.userEmail, "ada@x.com");
    const g = r.items.find((i) => i.id === 3)!;
    assert.equal(g.stage, "active"); assert.equal(g.cvUrl, null); assert.equal(g.accountState, "suspended"); assert.ok(g.suspendedUntil);
  });
  await test("approve or reject once, and the applicant is told", async () => {
    await assert.rejects(decideTutor(ctx, admin, { id: 1, approve: true, note: "" }), /already decided/);
    await decideTutor(ctx, admin, { id: 2, approve: false, note: "Need a CV" });
    assert.equal(fb.read("tutorApplications/2")!.status, "rejected"); assert.equal(fb.read("tutorApplications/2")!.adminNote, "Need a CV");
    await assert.rejects(decideTutor(ctx, admin, { id: 99, approve: true, note: "" }), /not found/);
    const t = [...fb.docs.keys()].filter((k) => k.startsWith("users/2/notifications/")).map((k) => fb.read(k)!.title);
    assert.deepEqual(t, ["Tutor application not approved"]);
  });
  await test("fee: set, waive, back to standard; not once paid or for active tutors", async () => {
    await setTutorFee(ctx, admin, { id: 1, feeKobo: 0 });
    assert.equal(fb.read("tutorApplications/1")!.feeOverrideKobo, 0);
    assert.ok([...fb.docs.keys()].some((k) => k.startsWith("users/1/notifications/")));
    await setTutorFee(ctx, admin, { id: 1, feeKobo: null });
    assert.equal(fb.read("tutorApplications/1")!.feeOverrideKobo, null);
    await assert.rejects(setTutorFee(ctx, admin, { id: 3, feeKobo: 0 }), /fully active/);
    fb.seed("tutorApplications/1", { ...fb.read("tutorApplications/1")!, feePaidAt: new Date() });
    await assert.rejects(setTutorFee(ctx, admin, { id: 1, feeKobo: 0 }), /already been settled|already/);
  });
  await test("grant makes a fully active tutor (new or existing application); remove takes it away", async () => {
    await assert.rejects(grantTutor(ctx, admin, { email: "nobody@x.com", action: "grant" }), /No member/);
    await assert.rejects(grantTutor(ctx, admin, { email: "boss@x.com", action: "grant" }), /Admin accounts/);
    await assert.rejects(grantTutor(ctx, admin, { email: "chi@x.com", action: "remove" }), /not a tutor/);
    assert.equal((await grantTutor(ctx, admin, { email: "chi@x.com", action: "grant" })).name, "chi");
    const made = fb.read("tutorApplications/4")!;
    assert.equal(made.status, "approved"); assert.equal(made.grandfathered, true); assert.ok(Number(made.id) >= 1);
    await grantTutor(ctx, admin, { email: "bola@x.com", action: "grant" }); // had a rejected application
    assert.equal(fb.read("tutorApplications/2")!.id, 2); assert.equal(fb.read("tutorApplications/2")!.grandfathered, true);
    await grantTutor(ctx, admin, { email: "chi@x.com", action: "remove" });
    assert.equal(fb.read("tutorApplications/4")!.status, "rejected"); assert.equal(fb.read("tutorApplications/4")!.grandfathered, false);
  });
  await test("recruits: who joined through whom, how far they got, counts and commission", async () => {
    fb.seed("referrals/1", { referrerId: 2, referredId: 1, status: "pending", rewardKobo: 0, createdAt: new Date(Date.now() - 3000) });
    fb.seed("referrals/4", { referrerId: 2, referredId: 4, status: "pending", rewardKobo: 0, createdAt: new Date(Date.now() - 2000) });
    fb.seed("referrals/6", { referrerId: 1, referredId: 6, status: "pending", rewardKobo: 0, createdAt: new Date(Date.now() - 1000) });
    u(6, "efe");
    fb.seed("tutorRecruitCommissions/a", { tutorId: 1, recruiterId: 2, commissionKobo: 500, status: "paid" });
    fb.seed("tutorRecruitCommissions/b", { tutorId: 1, recruiterId: 2, commissionKobo: 250, status: "paid" });
    fb.seed("tutorRecruitCommissions/c", { tutorId: 1, recruiterId: 2, commissionKobo: 999, status: "voided" });
    const applied = await tutorRecruits(ctx);
    assert.deepEqual(applied.rows.map((r) => r.userId), [4, 1]);
    const one = applied.rows.find((r) => r.userId === 1)!;
    assert.equal(one.recruiterName, "bola"); assert.equal(one.commissionKobo, 750); assert.equal(one.assistant, "waiting"); assert.equal(one.stage, "active");
    assert.equal(applied.commissionKobo, 750);
    assert.deepEqual(applied.counts, { signedUp: 3, applied: 2, assistantApproved: 0, training: 0, feeDue: 0, active: 1, rejected: 1 });
    const all = await tutorRecruits(ctx, "all");
    assert.equal(all.rows.length, 3); assert.equal(all.rows[0].stage, "none"); assert.equal(all.rows[0].status, null);
  });
  console.log(`\n${passed} passed`);
};
run().catch((e) => { console.error("FAILED:", e); process.exit(1); });
