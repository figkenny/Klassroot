import assert from "node:assert/strict";
import { hash } from "bcryptjs";
import superjson from "superjson";
import { makeCtx } from "../context";
import { login } from "../endpoints/auth";
import { sendTransfer } from "../transfers";
import { requestWithdrawal } from "../withdrawals";
import { buildPlan, verifyImport, writePlan, type Tables } from "../migrate/import";
import { readWallet } from "../money";
import { makeFakeFirebase } from "./fakeFirestore";

let passed = 0;
const test = async (name: string, fn: () => Promise<void>) => {
  await fn();
  passed++;
  console.log(`  ok  ${name}`);
};

const run = async () => {
  const fb = await makeFakeFirebase();
  const ctx = makeCtx({ ...fb.env, JWT_SECRET: "test-secret-test-secret-test-secret", PAYSTACK_SECRET_KEY: "sk" }, fb.fetchImpl);
  // rows exactly as the SQL export gives them: snake_case names, dates as text
  const tables: Tables = {
    users: [
      { id: 3, email: "Ada@Example.com", display_name: "Ada", role: "user", account_type: "worker", created_at: "2026-01-01T10:00:00Z", suspended_until: null, removed_at: null },
      { id: 7, email: "bola@example.com", display_name: "Bola", role: "user", account_type: "employer", created_at: "2026-02-01T10:00:00Z", suspended_until: null, removed_at: null },
    ],
    userPasswords: [{ user_id: 3, password_hash: await hash("secret-pass-1", 4) }, { user_id: 7, password_hash: await hash("secret-pass-2", 4) }],
    ledgerEntries: [
      { id: 1, user_id: 3, kind: "deposit", amount_kobo: 500_000, created_at: "2026-03-01T10:00:00Z" },
      { id: 2, user_id: 3, kind: "task_earning", amount_kobo: 300_000, created_at: "2026-03-02T10:00:00Z" },
      { id: 3, user_id: 3, kind: "classroom_payment", amount_kobo: -200_000, created_at: "2026-03-03T10:00:00Z" },
      { id: 4, user_id: 7, kind: "deposit", amount_kobo: 100_000, created_at: "2026-03-04T10:00:00Z" },
    ],
    deposits: [{ id: 1, user_id: 3, amount_kobo: 500_000, reference: "KR-OLD1", provider: "paystack", status: "confirmed", created_at: "2026-03-01T10:00:00Z", processed_at: "2026-03-01T10:01:00Z" }],
    withdrawals: [{ id: 41, user_id: 3, amount_kobo: 50_000, fee_kobo: 4000, status: "paid", bank_name: "GTB", account_number: "0123456789", account_name: "Ada", created_at: "2026-03-05T10:00:00Z" }],
    walletTransfers: [{ id: 9, sender_id: 3, recipient_id: 7, amount_kobo: 1000, note: "", created_at: "2026-03-06T10:00:00Z" }],
    appSettings: [{ key: "invite_commission_bps", value: "700" }],
    classrooms: [{ id: 5, tutor_id: 7, title: "Maths", price_kobo: 100_000, capacity: 10, status: "published", enroll_until: null }],
    classroomEnrollments: [{ id: 12, classroom_id: 5, student_id: 3, price_kobo: 100_000, tutor_kobo: 75_000, fee_kobo: 25_000, kp_used: 0 }],
    classroomPosts: [{ id: 30, classroom_id: 5, author_id: 7, body: "Hello", kind: "test", title: "T", subject: null, topic: null, diagram: null, created_at: "2026-03-01T10:00:00Z" }],
    classroomAttachments: [{ id: 2, post_id: 30, kind: "pdf", storage_key: "class-file/5/7/a.pdf", file_name: "a.pdf", size_bytes: 10 }],
    classroomAssessments: [{ id: 6, post_id: 30, time_limit_minutes: 10 }],
    classroomQuestions: [{ id: 9, assessment_id: 6, position: 1, question: "Q?", options: "[\"a\",\"b\"]", correct_index: 1, marks: 2, note: "", explanation: "" }],
    classroomComments: [{ id: 3, post_id: 30, author_id: 3, body: "hi", created_at: "2026-03-01T11:00:00Z" }],
    classroomAttempts: [{ id: 4, assessment_id: 6, student_id: 3, started_at: "2026-03-02T10:00:00Z", submitted_at: "2026-03-02T10:05:00Z", score: 2, total: 2, answers: "{\"9\":1}" }],
    userProfiles: [{ user_id: 3, username: "Ada_O", phone: null, bio: "hi", show_location: true, show_skills: true, show_phone: false }],
    notifications: [{ id: 11, user_id: 3, type: "x", title: "T", body: "", link: null, read_at: null, created_at: "2026-03-01T10:00:00Z" }],
    services: [{ id: 2, provider_id: 7, title: "S", description: "d", category: "Design", price_kobo: 50_000, delivery_hours: 24, active: true }],
    courseEnrollments: [{ id: 4, course_id: 8, student_id: 3, price_kobo: 0, creator_kobo: 0, fee_kobo: 0 }],
  };
  const plan = buildPlan(tables);

  console.log("plan");
  await test("the plan has every record, the right wallet totals and no problems", async () => {
    assert.deepEqual(plan.problems, []);
    assert.equal(plan.counts.users, 2);
    assert.equal(plan.counts.emailKeys, 2);
    assert.equal(plan.counts.ledger, 4);
    const w = plan.wallets.get(3)!;
    assert.deepEqual([w.balanceKobo, w.depositsKobo, w.spentKobo], [600_000, 500_000, 200_000]);
    assert.ok(plan.docs.some((d) => d.path === "counters/withdrawals" && (d.data as { next: number }).next === 42));
    assert.equal((plan.docs.find((d) => d.path === "classrooms/5")!.data as { enrolledCount: number }).enrolledCount, 1);
    assert.ok(plan.docs.some((d) => d.path === "classEnrollments/5_3"));
    assert.ok(plan.docs.some((d) => d.path === "counters/classEnrollments" && (d.data as { next: number }).next === 13));
    assert.ok(plan.docs.some((d) => d.path === "counters/users" && (d.data as { next: number }).next === 8));
  });
  await test("old-data problems are reported: duplicate emails, missing passwords, negative balances, unknown owners", async () => {
    const bad = buildPlan({
      users: [{ id: 1, email: "a@x.com", display_name: "A" }, { id: 2, email: "A@x.com", display_name: "B" }],
      ledgerEntries: [{ id: 1, user_id: 1, kind: "refund", amount_kobo: -5, created_at: "2026-01-01T00:00:00Z" }, { id: 2, user_id: 99, kind: "deposit", amount_kobo: 5, created_at: "2026-01-01T00:00:00Z" }],
    });
    const text = bad.problems.join("\n");
    assert.match(text, /share the email/);
    assert.match(text, /no password hash/);
    assert.match(text, /NEGATIVE balance/);
    assert.match(text, /unknown user 99/);
  });

  console.log("import");
  await test("writing the plan puts everything in Firestore and every wallet checks out", async () => {
    await writePlan(ctx.fs, plan, { batchSize: 3 });
    const v = await verifyImport(ctx.fs, plan);
    assert.deepEqual(v.mismatches, []);
    assert.equal(v.walletsChecked, 2);
  });
  await test("running it again changes nothing (safe to repeat)", async () => {
    const before = fb.docs.size;
    await writePlan(ctx.fs, plan);
    assert.equal(fb.docs.size, before);
    assert.equal((await verifyImport(ctx.fs, plan)).ok, true);
  });
  await test("a wrong wallet is caught", async () => {
    fb.seed("wallets/3", { ...(fb.read("wallets/3") as object), balanceKobo: 1 });
    const v = await verifyImport(ctx.fs, plan);
    assert.equal(v.ok, false);
    assert.match(v.mismatches.join(), /Wallet 3/);
    await writePlan(ctx.fs, plan);
  });

  console.log("after the import, the live code works on the imported data");
  await test("an imported member can sign in with their old password", async () => {
    const res = await login(new Request("https://x.test/l", { method: "POST", body: superjson.stringify({ email: "ada@example.com", password: "secret-pass-1" }) }), ctx);
    assert.equal(res.status, 200);
  });
  await test("withdraw rules use the imported wallet: only earned money (₦3,000), not the deposit", async () => {
    const wd = new Date().getUTCDay();
    const real = Date.prototype.getUTCDay;
    if (wd === 5) Date.prototype.getUTCDay = () => 2;
    try {
      await assert.rejects(requestWithdrawal(ctx, { id: 3, displayName: "Ada" }, { amountKobo: 350_000, bankCode: "058", bankName: "GTB", accountNumber: "0123456789" }), /Only money you earned/);
      await requestWithdrawal(ctx, { id: 3, displayName: "Ada" }, { amountKobo: 300_000, bankCode: "058", bankName: "GTB", accountNumber: "0123456789" });
      assert.ok(fb.read("withdrawals/42"), "new withdrawal got the next number after the imported ones");
    } finally {
      Date.prototype.getUTCDay = real;
    }
  });
  await test("a transfer works between imported members", async () => {
    await sendTransfer(ctx, { id: 7, displayName: "Bola", role: "user" }, { email: "ada@example.com", amountKobo: 20_000, note: "" });
    assert.equal((await readWallet(ctx.fs, 3)).balanceKobo, 600_000 - 300_000 + 20_000);
    assert.ok(fb.read("walletTransfers/10"), "transfer numbering continues after the imported ones");
  });

  await test("class posts import with their files, exam, comment summary and attempts", async () => {
    const d = new Map(plan.docs.map((x) => [x.path, x.data]));
    const post = d.get("classroomPosts/30") as any;
    assert.equal(post.attachmentIds[0], 2);
    assert.equal(post.assessment.questions[0].correctIndex, 1);
    assert.equal(post.commentCount, 1);
    assert.equal((d.get("classroomAttempts/6_3") as any).postId, 30);
    assert.equal((d.get("classroomAttempts/6_3") as any).classroomId, 5);
    assert.equal((d.get("counters/classroomPosts") as any).next, 31);
  });

  await test("profiles, notifications and services import", async () => {
    const d = new Map(plan.docs.map((x) => [x.path, x.data]));
    assert.equal((d.get("usernames/ada_o") as any).userId, 3);
    assert.equal((d.get("users/3/notifications/n11") as any).seq, 11);
    assert.equal((d.get("counters/services") as any).next, 3);
  });

  console.log(`\n${passed} tests passed`);
};
run().catch((e) => {
  console.error("FAILED:", e);
  process.exit(1);
});
