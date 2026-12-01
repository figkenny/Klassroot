import assert from "node:assert/strict";
import { makeCtx } from "../context";
import { postLedger, readWallet } from "../money";
import { getAttempt, overview, saveAnswers, startAttempt, submitAttempt, subscribe } from "../pq";
import { makeFakeFirebase } from "./fakeFirestore";

let passed = 0;
const test = async (name: string, fn: () => Promise<void>) => { await fn(); passed++; console.log(`  ok  ${name}`); };
const run = async () => {
  const fb = await makeFakeFirebase();
  const ctx = makeCtx({ ...fb.env, JWT_SECRET: "s".repeat(32) }, fb.fetchImpl);
  fb.seed("users/1", { id: 1, email: "a@x.com", emailLower: "a@x.com", displayName: "Ada", role: "user", accountType: "worker", removedAt: null, suspendedUntil: null });
  const ada = { id: 1, role: "user" }, admin = { id: 99, role: "admin" };
  for (let i = 1; i <= 8; i++) fb.seed(`pqQuestions/${i}`, { id: i, body: "waec", subject: "Biology", year: 2020 + (i % 2), question: `q${i}`, options: ["a", "b", "c", "d"], correctIndex: i % 4, explanation: `because ${i}`, status: "published", rnd: i / 10 });
  fb.seed("pqQuestions/9", { id: 9, body: "waec", subject: "Biology", year: 2020, question: "draft", options: ["a", "b"], correctIndex: 0, explanation: "", status: "draft", rnd: 0.5 });
  await postLedger(ctx.fs, [{ userId: 1, kind: "deposit", amountKobo: 300_000 }]);
  console.log("pq");
  await test("the catalog counts only published questions and works without a subscription", async () => {
    const o = await overview(ctx, ada);
    assert.equal(o.subscribed, false);
    const bio = o.catalog.find((c) => c.body === "waec")!.subjects[0];
    assert.equal(bio.subject, "Biology");
    assert.equal(bio.count, 8);
    assert.deepEqual(bio.years, [2021, 2020]);
    assert.equal((await overview(ctx, admin)).subscribed, true);
  });
  await test("starting needs a subscription; subscribing charges once and extends time", async () => {
    await assert.rejects(startAttempt(ctx, ada, { body: "waec", mode: "practice", subjects: ["Biology"], count: 10, timed: false }), /subscription/);
    await assert.rejects(subscribe(ctx, admin, 1), /already have full access/);
    await assert.rejects(subscribe(ctx, ada, 5), /Choose one of the plans/);
    const s = await subscribe(ctx, ada, 1);
    assert.equal(s.balanceKobo, 200_000);
    const first = new Date(s.expiresAt).getTime();
    const s2 = await subscribe(ctx, ada, 1);
    assert.ok(new Date(s2.expiresAt).getTime() > first + 25 * 86_400_000);
    assert.equal((await readWallet(ctx.fs, 1)).balanceKobo, 100_000);
    await assert.rejects(subscribe(ctx, ada, 12), /Insufficient/);
  });
  let id = 0;
  await test("an attempt picks random published questions and hides the answers until it is submitted", async () => {
    await assert.rejects(startAttempt(ctx, ada, { body: "waec", mode: "practice", subjects: ["Chemistry"], count: 10, timed: false }), /aren't enough/);
    id = (await startAttempt(ctx, ada, { body: "waec", mode: "practice", subjects: ["Biology"], count: 10, timed: true })).attemptId;
    const v = await getAttempt(ctx, ada, id);
    assert.equal(v.questions.length, 8); // only 8 published exist
    assert.ok(v.questions.every((q) => !("correctIndex" in q)));
    assert.ok(v.secondsLeft && v.secondsLeft > 0);
    assert.ok(!v.questions.some((q) => q.question === "draft"));
    await assert.rejects(getAttempt(ctx, { id: 2, role: "user" }, id), /not found/);
    await saveAnswers(ctx, ada, id, [0, 1, null]);
    assert.deepEqual((await getAttempt(ctx, ada, id)).answers.slice(0, 3), [0, 1, null]);
  });
  await test("submitting marks on the server once; then answers and reasons are shown", async () => {
    const v = await getAttempt(ctx, ada, id);
    const answers = v.questions.map((q) => (Number(q.question.slice(1)) % 4)); // all correct
    await submitAttempt(ctx, ada, id, answers);
    const done = await getAttempt(ctx, ada, id);
    assert.equal(done.submitted, true);
    assert.equal(done.score?.correct, 8);
    assert.ok(done.questions.every((q) => typeof q.correctIndex === "number" && q.explanation));
    await submitAttempt(ctx, ada, id, []); // second submit changes nothing
    assert.equal((await getAttempt(ctx, ada, id)).score?.correct, 8);
    await assert.rejects(saveAnswers(ctx, ada, id, []), /already submitted/);
    assert.equal((await overview(ctx, ada)).attempts[0].correct, 8);
  });
  await test("an attempt whose time is long gone is marked with the answers saved earlier", async () => {
    const id2 = (await startAttempt(ctx, ada, { body: "waec", mode: "practice", subjects: ["Biology"], count: 10, timed: true })).attemptId;
    await saveAnswers(ctx, ada, id2, [1, 1, 1]);
    const cur = (await ctx.fs.get<Record<string, unknown>>(`pqAttempts/${id2}`))!.data;
    fb.seed(`pqAttempts/${id2}`, { ...cur, startedAt: new Date(Date.now() - 3 * 3600_000) });
    const v = await getAttempt(ctx, ada, id2);
    assert.equal(v.submitted, true);
    assert.ok(v.score && v.score.total === 8);
  });
};
run().then(() => console.log(`\n${passed} passed`)).catch((e) => { console.error(e); process.exit(1); });
