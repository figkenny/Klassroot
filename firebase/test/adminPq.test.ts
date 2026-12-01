import assert from "node:assert/strict";
import { makeCtx } from "../context";
import { deletePqQuestions, pqAiDraft, pqBankList, pqOverview, savePqQuestions, setPqPrices } from "../adminPq";
import { quizAiDraft, quizQuestionList } from "../adminQuiz";
import { requireAiAccess, runAi } from "../ai";
import { rebuildCatalog } from "../pq";
import { makeFakeFirebase } from "./fakeFirestore";

let passed = 0;
const test = async (name: string, fn: () => Promise<void>) => { await fn(); passed++; console.log(`  ok  ${name}`); };
const run = async () => {
  const fb = await makeFakeFirebase();
  let aiReply = "";
  let aiStatus = 200;
  const aiCalls: { model: string; tools?: unknown; system: string }[] = [];
  const fetchImpl: typeof fetch = async (input, init) => {
    if (String(input) === "https://api.anthropic.com/v1/messages") {
      const b = JSON.parse(String(init!.body));
      aiCalls.push({ model: b.model, tools: b.tools, system: b.system });
      return new Response(JSON.stringify({ content: [{ type: "text", text: aiReply, citations: [{ url: "https://a.test/1" }] }] }), { status: aiStatus });
    }
    return fb.fetchImpl(input, init);
  };
  const ctx = makeCtx({ ...fb.env, JWT_SECRET: "s".repeat(32), ANTHROPIC_API_KEY: "k" }, fetchImpl);
  const u = (id: number, name: string, extra: Record<string, unknown> = {}) => fb.seed(`users/${id}`, { id, email: `${name}@x.com`, emailLower: `${name}@x.com`, displayName: name, role: "user", accountType: "worker", ...extra });
  u(1, "ada"); u(3, "boss", { role: "admin" });
  const admin = { id: 3, role: "admin" };
  const q = (extra = {}) => ({ question: "What is 2 + 2 here?", options: ["3", "4", "5"], correctIndex: 1, explanation: "Because", ...extra });
  console.log("admin pq + ai");

  await test("bank: add, validate first, list with filters, change, delete; the student catalog is refreshed", async () => {
    await assert.rejects(savePqQuestions(ctx, admin, { body: "waec", subject: "Maths", year: 2020, topic: "", school: "", status: "published", questions: [q(), q({ correctIndex: 4 })] }), /Question 2/);
    assert.equal((await pqBankList(ctx, { body: "all", subject: "", status: "all", q: "" })).total, 0);
    assert.deepEqual(await savePqQuestions(ctx, admin, { body: "waec", subject: "Maths", year: 2020, topic: "Algebra", school: "", status: "published", questions: [q(), q({ question: "Solve x + 1 = 3 please" })] }), { saved: 2 });
    await savePqQuestions(ctx, admin, { body: "jamb", subject: "English", year: null, topic: "", school: "", status: "draft", questions: [q({ question: "Choose the right word please" })] });
    const all = await pqBankList(ctx, { body: "all", subject: "", status: "all", q: "" });
    assert.equal(all.total, 3); assert.deepEqual(all.items.map((i) => i.id), [3, 2, 1]);
    assert.equal(all.items[0].status, "draft");
    assert.equal((await pqBankList(ctx, { body: "waec", subject: "", status: "all", q: "" })).items.length, 2);
    assert.equal((await pqBankList(ctx, { body: "all", subject: "English", status: "all", q: "" })).items.length, 1);
    assert.equal((await pqBankList(ctx, { body: "all", subject: "", status: "all", q: "algebra" })).items.length, 2);
    assert.equal((await pqBankList(ctx, { body: "all", subject: "", status: "published", q: "" })).items.length, 2);
    assert.ok(fb.read("pqQuestions/1")!.rnd !== undefined);
    await rebuildCatalog(ctx); assert.ok(fb.has("pqCatalog/main"));
    await savePqQuestions(ctx, admin, { id: 2, body: "waec", subject: "Maths", year: 2021, topic: "", school: "", status: "published", questions: [q({ question: "Changed question text" })] });
    assert.equal(fb.has("pqCatalog/main"), false);
    assert.equal(fb.read("pqQuestions/2")!.question, "Changed question text"); assert.equal(fb.read("pqQuestions/2")!.year, 2021);
    await assert.rejects(savePqQuestions(ctx, admin, { id: 2, body: "waec", subject: "Maths", year: null, topic: "", school: "", status: "published", questions: [q(), q()] }), /exactly one/);
    await assert.rejects(savePqQuestions(ctx, admin, { id: 99, body: "waec", subject: "Maths", year: null, topic: "", school: "", status: "published", questions: [q()] }), /not found/);
    assert.deepEqual(await deletePqQuestions(ctx, admin, [1, 99]), { deleted: 1 });
    assert.equal(fb.has("pqQuestions/1"), false);
  });

  await test("overview and prices", async () => {
    fb.seed("pqSubscriptions/1", { id: 1, userId: 1, months: 1, priceKobo: 100_000, expiresAt: new Date(Date.now() + 86400_000) });
    fb.seed("pqSubscriptions/2", { id: 2, userId: 1, months: 1, priceKobo: 100_000, expiresAt: new Date(Date.now() + 2 * 86400_000) });
    fb.seed("pqSubscriptions/3", { id: 3, userId: 9, months: 1, priceKobo: 50_000, expiresAt: new Date(Date.now() - 86400_000) });
    await setPqPrices(ctx, admin, { oneMonthKobo: 120_000, threeMonthsKobo: 300_000, twelveMonthsKobo: 1_000_000 });
    const o = await pqOverview(ctx);
    assert.deepEqual(o.prices, [{ months: 1, priceKobo: 120_000 }, { months: 3, priceKobo: 300_000 }, { months: 12, priceKobo: 1_000_000 }]);
    assert.equal(o.activeSubscribers, 1); assert.equal(o.revenueKobo, 250_000);
    assert.deepEqual(o.questionsByBody.find((b) => b.body === "waec"), { body: "waec", published: 1, draft: 0 });
    assert.deepEqual(o.questionsByBody.find((b) => b.body === "jamb"), { body: "jamb", published: 0, draft: 1 });
  });

  await test("AI: drafts are cleaned, never saved; tutors need approval and have a daily limit; web search and sources work", async () => {
    aiReply = 'Here: {"questions":[{"question":"Which gas do plants take in?","options":["Oxygen","Carbon dioxide","Helium","Neon"],"correctIndex":1,"explanation":"Photosynthesis."},{"bad":1}]}';
    const d = await pqAiDraft(ctx, admin, { body: "waec", subject: "Biology", topic: "Photosynthesis", count: 5 });
    assert.equal(d.questions.length, 1); assert.equal(d.questions[0].options[d.questions[0].correctIndex], "Carbon dioxide");
    assert.equal(aiCalls[0].model, "claude-haiku-5-5"); assert.match(aiCalls[0].system, /WAEC/i);
    assert.equal((await pqBankList(ctx, { body: "all", subject: "Biology", status: "all", q: "" })).items.length, 0);
    aiReply = "no json at all";
    await assert.rejects(pqAiDraft(ctx, admin, { body: "waec", subject: "Biology", topic: "Photosynthesis", count: 5 }), /couldn't be read/);
    aiReply = '{"questions":[{"question":"Capital of Nigeria is?","options":["Lagos","Abuja","Kano","Ibadan"],"correctIndex":1},{"question":"Already written one","options":["a","b","c","d"],"correctIndex":0}]}';
    const z = await quizAiDraft(ctx, admin, { topic: "Nigeria", stage: "final", count: 5, avoid: ["Already written one"] });
    assert.equal(z.count, 1); assert.match(z.lines, /^Capital of Nigeria is\? \| .+ \| [1-4]$/);
    // access rules
    const tutor = { id: 1, role: "user" };
    await assert.rejects(requireAiAccess(ctx, tutor), /approved tutors and admins/);
    fb.seed("tutorApplications/1", { id: 1, userId: 1, status: "approved", grandfathered: true });
    await requireAiAccess(ctx, tutor);
    for (let i = 0; i < 30; i++) fb.seed(`aiUsage/u${i}`, { userId: 1, kind: "x", createdAt: new Date() });
    await assert.rejects(requireAiAccess(ctx, tutor), /today's AI limit/);
    await requireAiAccess(ctx, admin);
    const r = await runAi(ctx, { actor: admin, kind: "research", instructions: "i", input: "x", webSearch: true });
    assert.deepEqual(r.sources, ["https://a.test/1"]); assert.ok(aiCalls[aiCalls.length - 1].tools);
    assert.ok([...fb.docs.keys()].some((k) => k.startsWith("aiUsage/") && fb.read(k)!.userId === 3));
    aiStatus = 401; await assert.rejects(runAi(ctx, { actor: admin, kind: "x", instructions: "i", input: "x" }), /temporarily unavailable/);
    aiStatus = 429; await assert.rejects(runAi(ctx, { actor: admin, kind: "x", instructions: "i", input: "x" }), /busy/);
    aiStatus = 200;
    const noKey = makeCtx({ ...fb.env, JWT_SECRET: "s".repeat(32) }, fetchImpl);
    await assert.rejects(runAi(noKey, { actor: admin, kind: "x", instructions: "i", input: "x" }), /temporarily unavailable/);
  });

  await test("quiz questions: shown with answers; a stage locks once students have played it", async () => {
    fb.seed("quizQuestions/1", { id: 1, competitionId: 5, stage: "state_round", question: "Q1", options: ["a", "b"], correctIndex: 0 });
    fb.seed("quizQuestions/2", { id: 2, competitionId: 5, stage: "final", question: "Q2", options: ["a", "b"], correctIndex: 1 });
    fb.seed("quizQuestions/3", { id: 3, competitionId: 6, stage: "final", question: "Other", options: ["a", "b"], correctIndex: 1 });
    fb.seed("quizAttempts/1", { id: 1, competitionId: 5, stage: "state_round", userId: 1 });
    const r = await quizQuestionList(ctx, 5);
    assert.deepEqual(r.questions.map((x) => [x.id, x.locked]), [[1, true], [2, false]]);
  });
  console.log(`\n${passed} passed`);
};
run().catch((e) => { console.error("FAILED:", e); process.exit(1); });
