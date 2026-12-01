// Admin: the past-questions bank (prices, overview, questions, AI drafts).
import { extractJson, cleanQuestions, shuffleOptions } from "../helpers/aiParse";
import { HttpError } from "../helpers/HttpError";
import { PQ_BODY_KEYS, PQ_PLAN_MONTHS, bodyLabel, checkBankQuestion, type PqBody } from "../helpers/pastQuestions";
import { runAi, requireAiAccess, SYSTEM_BASE } from "./ai";
import { auditWrite } from "./audit";
import { C } from "./collections";
import type { Ctx } from "./context";
import { nextNumericId } from "./counters";
import { PQ_COLLECTIONS, getPqPrices } from "./pq";

type Actor = { id: number; role?: string };
type Q = { id: number; body: string; subject: string; year: number | null; topic: string; school: string; question: string; options: string[]; correctIndex: number; explanation: string; status: string; rnd: number; createdBy?: number };
const stale = (ctx: Ctx) => ctx.fs.delete(`${PQ_COLLECTIONS.catalog}/main`); // students' catalog is rebuilt the next time someone opens it

export async function pqOverview(ctx: Ctx) {
  const now = new Date();
  const [prices, subs, rev, ...counts] = await Promise.all([
    getPqPrices(ctx),
    ctx.fs.query<{ userId: number }>(PQ_COLLECTIONS.subscriptions, { where: [["expiresAt", ">", now]], limit: 20000 }),
    ctx.fs.aggregate(PQ_COLLECTIONS.subscriptions, {}, [{ alias: "kobo", sumField: "priceKobo" }]),
    ...PQ_BODY_KEYS.flatMap((b) => (["published", "draft"] as const).map((s) => ctx.fs.aggregate(PQ_COLLECTIONS.questions, { where: [["body", "==", b], ["status", "==", s]] }, [{ alias: "n", count: true }]))),
  ]);
  return {
    prices: PQ_PLAN_MONTHS.map((m) => ({ months: m, priceKobo: prices[m] })),
    activeSubscribers: new Set(subs.map((s) => s.data.userId)).size,
    revenueKobo: rev.kobo,
    questionsByBody: PQ_BODY_KEYS.map((body, i) => ({ body, published: counts[i * 2].n, draft: counts[i * 2 + 1].n })),
  };
}

export async function setPqPrices(ctx: Ctx, actor: Actor, input: { oneMonthKobo: number; threeMonthsKobo: number; twelveMonthsKobo: number }) {
  const value = JSON.stringify({ 1: input.oneMonthKobo, 3: input.threeMonthsKobo, 12: input.twelveMonthsKobo });
  await ctx.fs.commit([{ type: "set", path: `${C.appSettings}/pq_prices`, data: { value } }, auditWrite({ actorId: actor.id, action: "pq_prices_changed", targetType: "setting", targetId: "pq_prices", detail: value })]);
  return { ok: true as const };
}

export async function pqBankList(ctx: Ctx, input: { body: string; subject: string; status: string; q: string }) {
  const where: [string, "==", unknown][] = [];
  if (input.body !== "all") where.push(["body", "==", input.body]);
  if (input.status !== "all") where.push(["status", "==", input.status]);
  const inCode = !!(input.subject || input.q);
  let rows = (await ctx.fs.query<Q>(PQ_COLLECTIONS.questions, { where, orderBy: [["id", "desc"]], limit: inCode ? 3000 : 100 })).map((d) => d.data);
  if (input.subject) rows = rows.filter((r) => r.subject === input.subject);
  if (input.q) { const q = input.q.toLowerCase(); rows = rows.filter((r) => r.question.toLowerCase().includes(q) || (r.topic ?? "").toLowerCase().includes(q)); }
  const total = await ctx.fs.aggregate(PQ_COLLECTIONS.questions, {}, [{ alias: "n", count: true }]);
  return {
    items: rows.slice(0, 100).map((r) => ({ id: r.id, body: r.body as PqBody, subject: r.subject, year: r.year ?? null, topic: r.topic ?? "", school: r.school ?? "", question: r.question, options: r.options, correctIndex: r.correctIndex, explanation: r.explanation ?? "", status: r.status === "draft" ? ("draft" as const) : ("published" as const) })),
    total: total.n,
  };
}

type BankInput = { id?: number; body: PqBody; subject: string; year: number | null; topic: string; school: string; status: "published" | "draft"; questions: { question: string; options: string[]; correctIndex: number; explanation: string }[] };
export async function savePqQuestions(ctx: Ctx, actor: Actor, input: BankInput) {
  input.questions.forEach((q, i) => { const problem = checkBankQuestion(q); if (problem) throw new HttpError(400, `Question ${i + 1}: ${problem}`); });
  const common = { body: input.body, subject: input.subject, year: input.year, topic: input.topic, school: input.school, status: input.status };
  if (input.id !== undefined) {
    if (input.questions.length !== 1) throw new HttpError(400, "Changing a question takes exactly one question.");
    const q = input.questions[0];
    if (!(await ctx.fs.get(`${PQ_COLLECTIONS.questions}/${input.id}`))) throw new HttpError(404, "Question not found");
    await ctx.fs.update(`${PQ_COLLECTIONS.questions}/${input.id}`, { ...common, question: q.question, options: q.options, correctIndex: q.correctIndex, explanation: q.explanation });
    await stale(ctx);
    return { saved: 1 };
  }
  const now = new Date();
  await ctx.fs.transaction(async (tx) => {
    for (const q of input.questions) {
      const id = await nextNumericId(tx, "pqQuestions");
      tx.write({ type: "set", path: `${PQ_COLLECTIONS.questions}/${id}`, mustNotExist: true, data: { id, ...common, question: q.question, options: q.options, correctIndex: q.correctIndex, explanation: q.explanation, createdBy: actor.id, createdAt: now, rnd: Math.random() } });
    }
    tx.write(auditWrite({ actorId: actor.id, action: "pq_questions_added", targetType: "pq_bank", targetId: `${input.body}/${input.subject}`, detail: `${input.questions.length} questions (${input.status})` }));
  });
  await stale(ctx);
  return { saved: input.questions.length };
}

export async function deletePqQuestions(ctx: Ctx, actor: Actor, ids: number[]) {
  const found = (await Promise.all(ids.map((id) => ctx.fs.get(`${PQ_COLLECTIONS.questions}/${id}`)))).filter((d) => d !== null);
  await ctx.fs.commit([...found.map((d) => ({ type: "delete" as const, path: d!.path })), auditWrite({ actorId: actor.id, action: "pq_questions_deleted", targetType: "pq_bank", targetId: String(ids.length), detail: ids.slice(0, 20).join(",") })]);
  await stale(ctx);
  return { deleted: found.length };
}

// Original practice questions in the style of an exam body. They are never saved by this call: the admin reviews every one first.
export async function pqAiDraft(ctx: Ctx, actor: Actor & { role: string }, input: { body: PqBody; subject: string; topic: string; count: number }) {
  await requireAiAccess(ctx, actor);
  const { text } = await runAi(ctx, {
    actor, kind: "pq_questions", maxOutputTokens: 6000,
    instructions:
      SYSTEM_BASE +
      ` Write exactly ${input.count} original multiple-choice practice questions in the style of the ${bodyLabel(input.body)} ${input.subject} syllabus in Nigeria. ` +
      "Do NOT copy or recall real past-paper questions word for word; write new questions of the same style and difficulty. " +
      "Each question has exactly 4 short options with exactly one correct answer; wrong options must be plausible but clearly wrong. " +
      "Double-check every fact, calculation and answer. Do not use 'all of the above' or 'none of the above'. Plain text only. " +
      "For each question write a clear explanation (two or three sentences) of why the correct answer is right and, where useful, why a common wrong choice is wrong. " +
      'Reply with ONLY valid JSON: {"questions":[{"question":"...","options":["...","...","...","..."],"correctIndex":0,"explanation":"..."}]} where correctIndex is the 0-based position of the correct option.',
    input: `Subject: ${input.subject}\nTopic: ${input.topic}`,
  });
  const questions = cleanQuestions(extractJson(text), input.count).map((q) => shuffleOptions(q));
  if (questions.length === 0) throw new HttpError(502, "The assistant's answer couldn't be read. Please try again.");
  return { questions };
}
