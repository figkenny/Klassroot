import assert from "node:assert/strict";
import { makeCtx, type R2Like } from "../context";
import { appointmentLookup, applyAsTutor, myTutorProfile, payTutorFee, publicTutorProfile, saveTutorProfile, startTraining, tutorStatus } from "../tutor";
import { postLedger } from "../money";
import { makeFakeFirebase } from "./fakeFirestore";
import { sweepTutorApplications } from "../tutor";
import { decideTutor } from "../adminTutors";

let passed = 0;
const test = async (name: string, fn: () => Promise<void>) => { await fn(); passed++; console.log(`  ok  ${name}`); };
const run = async () => {
  const fb = await makeFakeFirebase();
  const files = new Map<string, { data: ArrayBuffer }>();
  const FILES: R2Like = {
    put: async (k, v) => void files.set(k, { data: v as ArrayBuffer }),
    head: async (k) => (files.has(k) ? { size: files.get(k)!.data.byteLength } : null),
    delete: async (k) => void files.delete(k),
    get: async (k, o) => { const f = files.get(k); if (!f) return null; const bytes = new Uint8Array(f.data).slice(o?.range?.offset ?? 0, o?.range ? (o.range.offset + (o.range.length ?? f.data.byteLength)) : undefined); return { body: new Response(bytes).body, size: f.data.byteLength, httpMetadata: {} }; },
  };
  const ctx = makeCtx({ ...fb.env, JWT_SECRET: "s".repeat(32), FILES }, fb.fetchImpl);
  const u = (id: number, name: string, extra: Record<string, unknown> = {}) => fb.seed(`users/${id}`, { id, email: `${name}@x.com`, emailLower: `${name}@x.com`, displayName: name, avatarUrl: null, role: "user", accountType: "worker", suspendedUntil: null, removedAt: null, ...extra });
  u(1, "ngozi"); u(2, "boss", { role: "admin" }); u(3, "recruiter"); u(4, "employer", { accountType: "employer" });
  const mk = (id: number, name: string, extra = {}) => ({ id, displayName: name, email: `${name}@x.com`, role: "user", accountType: "worker", ...extra });
  const ngozi = mk(1, "ngozi"), employer = mk(4, "employer", { accountType: "employer" });
  fb.seed("referrals/1", { referrerId: 3, referredId: 1, status: "pending" });
  fb.seed("appSettings/tutor_recruit_bps", { key: "tutor_recruit_bps", value: "1000" });
  fb.seed("courses/50", { id: 50, creatorId: 2, title: "Intro to Desktop Publishing", status: "published", priceKobo: 0, enrolledCount: 0, lessonCount: 0, outcomes: [] });
  const body = { headline: "Maths teacher", bio: "b".repeat(40), subjects: "Mathematics", experienceYears: 5, qualifications: "BSc" };
  console.log("tutor");
  await test("only member accounts apply; admins are told; applying again keeps one application", async () => {
    await assert.rejects(applyAsTutor(ctx, employer, body), /member accounts/);
    await applyAsTutor(ctx, ngozi, body);
    assert.ok([...fb.docs.keys()].some((k) => k.startsWith("users/2/notifications/")));
    await applyAsTutor(ctx, ngozi, { ...body, headline: "Maths and physics" });
    const s = await tutorStatus(ctx, ngozi);
    assert.equal(s.status, "pending"); assert.equal(s.stage, "pending"); assert.equal(s.application?.headline, "Maths and physics"); assert.equal(s.canTeach, false);
    await assert.rejects(startTraining(ctx, ngozi), /hasn't been approved/);
  });
  await test("a waiting application goes to the admins, then is approved if no admin is online for 10 minutes", async () => {
    const old = (m: number) => new Date(Date.now() - m * 60_000);
    await ctx.fs.commit([{ type: "update", path: "tutorApplications/1", data: { updatedAt: old(6) } }]);
    const a = await tutorStatus(ctx, ngozi);
    assert.equal(a.reviewedByAssistant, true); assert.equal(a.status, "pending");
    fb.seed("sessions/s1", { userId: 2, createdAt: old(1), lastAccessed: old(1), expiresAt: new Date(Date.now() + 86_400_000) });
    await ctx.fs.commit([{ type: "update", path: "tutorApplications/1", data: { aiReviewedAt: old(11) } }]);
    assert.equal((await tutorStatus(ctx, ngozi)).status, "pending", "an admin is online, so it waits");
    await ctx.fs.commit([{ type: "update", path: "sessions/s1", data: { lastAccessed: old(30) } }]);
    const b = await tutorStatus(ctx, ngozi);
    assert.equal(b.status, "approved"); assert.equal(b.stage, "training");
  });
  await test("the Tutor Assistant approves a clear application at once (tentatively); an admin can revoke it", async () => {
    let verdict = '{"decision":"approve","reason":"Clear and genuine."}';
    const aiFetch: typeof fetch = async (input, init) => String(input).includes("generativelanguage.googleapis.com")
      ? new Response(JSON.stringify({ candidates: [{ content: { parts: [{ text: verdict }] } }] }))
      : fb.fetchImpl(input, init);
    const ai = makeCtx({ ...fb.env, JWT_SECRET: "s".repeat(32), FILES, GEMINI_API_KEY: "k" }, aiFetch);
    u(7, "tunde"); u(8, "kemi"); u(9, "sade");
    const tunde = mk(7, "tunde"), kemi = mk(8, "kemi");
    await applyAsTutor(ai, tunde, body);
    assert.equal((await ai.fs.get<{ status: string; aiDecision: string }>("tutorApplications/7"))!.data.status, "approved");
    assert.equal((await ai.fs.get<{ aiDecision: string }>("tutorApplications/7"))!.data.aiDecision, "approved");
    assert.ok([...fb.docs.keys()].some((k) => k.startsWith("users/7/notifications/")), "the applicant is told");
    // an admin can still revoke it
    await decideTutor(ai, { id: 2 }, { id: (await ai.fs.get<{ id: number }>("tutorApplications/7"))!.data.id, approve: false, note: "Please add more detail." });
    assert.equal((await ai.fs.get<{ status: string }>("tutorApplications/7"))!.data.status, "rejected");
    // unclear: passed to the admins, who have 10 minutes
    verdict = '{"decision":"escalate","reason":"Too vague."}';
    await applyAsTutor(ai, kemi, body);
    const k = (await ai.fs.get<{ status: string; aiDecision: string }>("tutorApplications/8"))!.data;
    assert.equal(k.status, "pending"); assert.equal(k.aiDecision, "escalated");
    // admin online: the sweep leaves it; admin away for 10+ minutes: the sweep approves it for them
    const old = (m: number) => new Date(Date.now() - m * 60_000);
    await ai.fs.commit([{ type: "update", path: "tutorApplications/8", data: { aiReviewedAt: old(11) } }, { type: "set", path: "sessions/s9", data: { userId: 2, createdAt: old(1), lastAccessed: old(1), expiresAt: new Date(Date.now() + 86_400_000) } }]);
    await sweepTutorApplications(ai);
    assert.equal((await ai.fs.get<{ status: string }>("tutorApplications/8"))!.data.status, "pending");
    await ai.fs.commit([{ type: "update", path: "sessions/s9", data: { lastAccessed: old(30) } }, { type: "update", path: "sessions/s1", data: { lastAccessed: old(30) } }]);
    await sweepTutorApplications(ai);
    assert.equal((await ai.fs.get<{ status: string }>("tutorApplications/8"))!.data.status, "approved");
  });
  await test("training, then the fee: needs the exam first, then money, then a letter", async () => {
    fb.seed("appSettings/tutor_training_course_id", { key: "tutor_training_course_id", value: "50" });
    const t = await startTraining(ctx, ngozi);
    assert.equal(t.courseId, 50);
    await startTraining(ctx, ngozi); // twice is fine
    assert.equal((await tutorStatus(ctx, ngozi)).training?.enrolled, true);
    await assert.rejects(payTutorFee(ctx, ngozi), /exam first/);
    fb.seed("certificates/9", { id: 9, enrollmentId: 9, studentId: 1, courseId: 50, code: "KLR-CERT-1" });
    const s = await tutorStatus(ctx, ngozi);
    assert.equal(s.training?.passed, true); assert.equal(s.training?.certificateCode, "KLR-CERT-1"); assert.equal(s.stage, "fee");
    await assert.rejects(payTutorFee(ctx, ngozi), /Insufficient/);
    await postLedger(ctx.fs, [{ userId: 1, kind: "deposit", amountKobo: 1_000_000 }]);
    assert.equal((await payTutorFee(ctx, ngozi)).feeKobo, 500_000);
    await assert.rejects(payTutorFee(ctx, ngozi), /already paid/);
    const done = await tutorStatus(ctx, ngozi);
    assert.equal(done.canTeach, true); assert.equal(done.fee.paid, true);
    assert.match(done.appointment!.code, /^KLR-TA-/);
    assert.equal((await ctx.fs.get<{ balanceKobo: number }>("wallets/1"))!.data.balanceKobo, 500_000);
    assert.equal((await ctx.fs.get<{ balanceKobo: number }>("wallets/3"))!.data.balanceKobo, 50_000, "the recruiter earned 10%");
    const v = await appointmentLookup(ctx, done.appointment!.code.toLowerCase());
    assert.equal(v.valid, true); if (v.valid) assert.equal(v.tutorName, "ngozi");
    assert.equal((await appointmentLookup(ctx, "KLR-TA-AAAA-AAAA")).valid, false);
    assert.equal((await appointmentLookup(ctx, "nonsense")).valid, false);
  });
  await test("profile: starts from the application, saves, shows courses and sample safely", async () => {
    const p0 = await myTutorProfile(ctx, ngozi);
    assert.equal(p0.saved, false); assert.equal(p0.headline, "Maths and physics");
    await assert.rejects(saveTutorProfile(ctx, ngozi, { ...p0, sampleTitle: "x", sampleKind: "text", sampleText: "short", sampleUrl: null, sampleFileKey: null, experienceYears: 5 }), /50 characters/);
    await assert.rejects(saveTutorProfile(ctx, ngozi, { ...p0, sampleTitle: "My sample", sampleKind: "file", sampleText: null, sampleUrl: null, sampleFileKey: "tutor-sample/1/aaaa.pdf", experienceYears: 5 }), /didn't finish/);
    files.set("private/tutor-sample/1/aaaa.pdf", { data: new TextEncoder().encode("%PDF-1.4 hello").buffer as ArrayBuffer });
    await saveTutorProfile(ctx, ngozi, { ...p0, headline: "Best maths tutor", sampleTitle: "My sample", sampleKind: "file", sampleText: null, sampleUrl: null, sampleFileKey: "tutor-sample/1/aaaa.pdf", experienceYears: 5 });
    fb.seed("courses/51", { id: 51, creatorId: 1, title: "Algebra", status: "published", priceKobo: 100_000, enrolledCount: 3, lessonCount: 4, outcomes: [] });
    fb.seed("courseReviews/1", { id: 1, enrollmentId: 1, courseId: 51, studentId: 3, rating: 4, comment: "", createdAt: new Date(), updatedAt: new Date() });
    const pub = await publicTutorProfile(ctx, 1);
    assert.equal(pub.profile.headline, "Best maths tutor"); assert.equal(pub.stats.courses, 1); assert.equal(pub.stats.learners, 3); assert.equal(pub.stats.ratingAvg, 4);
    assert.ok(pub.sample?.fileUrl); assert.equal(pub.sample?.fileType, "pdf");
    await assert.rejects(publicTutorProfile(ctx, 4), /not found/);
    await assert.rejects(myTutorProfile(ctx, employer), /Only approved tutors/);
  });
  console.log(`${passed} passed`);
};
run().catch((e) => { console.error(e); process.exit(1); });
