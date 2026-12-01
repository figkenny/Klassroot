// Past Questions & Mock Exams. Documents: pqQuestions/{id} (each carries a random number `rnd` between 0 and 1, used to pick
// random questions without reading the whole bank), pqAttempts/{id}, pqSubscriptions/{id}, pqCatalog/main (cached counts).
import { HttpError } from "../helpers/HttpError";
import { formatNaira } from "../helpers/formatNaira";
import { MIN_QUESTIONS_FOR_ATTEMPT, PQ_BODY_KEYS, PQ_PLAN_MONTHS, bodyLabel, checkMockSubjects, isPlanMonths, mockPlan, parsePrices, planLabel, practiceMinutes, scoreAttempt, secondsLeft, subscriptionEnd, withinTime, type AttemptScore, type PqBody, type PqMode } from "../helpers/pastQuestions";
import type { PqAttemptSummary, PqAttemptView, PqCatalogBody } from "../helpers/pqTypes";
import { C } from "./collections";
import type { Ctx } from "./context";
import { nextNumericId } from "./counters";
import type { Tx } from "./firestore";
import { InsufficientFundsError, applyLedger } from "./money";
import { notify } from "./notify";

export const PQ_COLLECTIONS = { questions: "pqQuestions", attempts: "pqAttempts", subscriptions: "pqSubscriptions", catalog: "pqCatalog" } as const;
type Question = { id: number; body: string; subject: string; year: number | null; question: string; options: string[]; correctIndex: number; explanation: string; status: string; rnd: number };
type AttemptDoc = { id: number; userId: number; body: string; mode: string; subjects: string[]; year: number | null; questionIds: number[]; answers: unknown[]; limitSeconds: number | null; total: number; correct: number | null; result: AttemptScore | null; startedAt: Date; submittedAt: Date | null };
type Actor = { id: number; role: string };
const CATALOG_MAX_AGE_MS = 6 * 3600_000;

export const cleanAnswers = (raw: unknown, total: number): (number | null)[] => {
  const list = Array.isArray(raw) ? raw : [];
  return Array.from({ length: total }, (_, i) => (typeof list[i] === "number" && Number.isInteger(list[i]) && list[i] >= 0 && list[i] <= 4 ? (list[i] as number) : null));
};

export async function getPqPrices(ctx: Ctx) {
  return parsePrices((await ctx.fs.get<{ value: string }>(`${C.appSettings}/pq_prices`))?.data.value);
}
export async function getPqExpiry(ctx: Ctx, userId: number): Promise<Date | null> {
  const r = await ctx.fs.query<{ expiresAt: Date }>(PQ_COLLECTIONS.subscriptions, { where: [["userId", "==", userId]], orderBy: [["expiresAt", "desc"]], limit: 1 });
  return r[0]?.data.expiresAt ?? null;
}
export async function requirePqSubscription(ctx: Ctx, actor: Actor) {
  if (actor.role === "admin") return;
  const end = await getPqExpiry(ctx, actor.id);
  if (!(end && end.getTime() > Date.now())) throw new HttpError(402, "Past Questions and Mock Exams need a subscription. Subscribe to unlock them.");
}

// Counts of published questions per exam body / subject / year. Cached for a few hours (the admin tools refresh it when the bank changes).
export async function rebuildCatalog(ctx: Ctx): Promise<PqCatalogBody[]> {
  const qs = await ctx.fs.query<Question>(PQ_COLLECTIONS.questions, { where: [["status", "==", "published"]], limit: 20000 });
  const catalog: PqCatalogBody[] = PQ_BODY_KEYS.map((body) => {
    const by = new Map<string, { count: number; years: Set<number> }>();
    for (const { data: q } of qs) {
      if (q.body !== body) continue;
      const e = by.get(q.subject) ?? { count: 0, years: new Set<number>() };
      e.count++;
      if (typeof q.year === "number") e.years.add(q.year);
      by.set(q.subject, e);
    }
    return { body, subjects: [...by.entries()].sort((a, b) => a[0].localeCompare(b[0])).map(([subject, e]) => ({ subject, count: e.count, years: [...e.years].sort((a, b) => b - a) })) };
  });
  await ctx.fs.commit([{ type: "set", path: `${PQ_COLLECTIONS.catalog}/main`, data: { catalog, builtAt: new Date() } }]);
  return catalog;
}
const getCatalog = async (ctx: Ctx) => {
  const c = await ctx.fs.get<{ catalog: PqCatalogBody[]; builtAt: Date }>(`${PQ_COLLECTIONS.catalog}/main`);
  return c && Date.now() - c.data.builtAt.getTime() < CATALOG_MAX_AGE_MS ? c.data.catalog : rebuildCatalog(ctx);
};

export async function overview(ctx: Ctx, actor: Actor) {
  const [expiry, prices, catalog, attempts] = await Promise.all([
    getPqExpiry(ctx, actor.id), getPqPrices(ctx), getCatalog(ctx),
    ctx.fs.query<AttemptDoc>(PQ_COLLECTIONS.attempts, { where: [["userId", "==", actor.id]], orderBy: [["id", "desc"]], limit: 15 }),
  ]);
  return {
    subscribed: actor.role === "admin" || (expiry !== null && expiry.getTime() > Date.now()),
    isAdmin: actor.role === "admin",
    expiresAt: expiry ? expiry.toISOString() : null,
    prices: PQ_PLAN_MONTHS.map((m) => ({ months: m, priceKobo: prices[m] })),
    catalog,
    attempts: attempts.map(({ data: a }): PqAttemptSummary => ({ id: a.id, body: a.body as PqBody, mode: a.mode as PqMode, subjects: a.subjects, total: a.total, correct: a.correct, startedAt: a.startedAt.toISOString(), submittedAt: a.submittedAt ? a.submittedAt.toISOString() : null })),
  };
}

// Subscribing (or renewing) pays from the member's balance. New time is added on to whatever is left.
export async function subscribe(ctx: Ctx, actor: Actor, months: number) {
  if (actor.role === "admin") throw new HttpError(403, "Admin accounts already have full access.");
  if (!isPlanMonths(months)) throw new HttpError(400, "Choose one of the plans.");
  const price = (await getPqPrices(ctx))[months];
  let done: { expiresAt: Date; balanceKobo: number };
  try {
    done = await ctx.fs.transaction(async (tx) => {
      const now = new Date();
      const cur = (await ctx.fs.query<{ expiresAt: Date }>(PQ_COLLECTIONS.subscriptions, { where: [["userId", "==", actor.id]], orderBy: [["expiresAt", "desc"]], limit: 1 }))[0]?.data.expiresAt ?? null;
      const expiresAt = subscriptionEnd(cur, months, now);
      const w = (await applyLedger(tx, [{ userId: actor.id, kind: "pq_subscription", amountKobo: -price, note: `Past Questions subscription (${planLabel(months)})` }])).get(actor.id)!;
      const id = await nextNumericId(tx, "pqSubscriptions");
      tx.write({ type: "set", path: `${PQ_COLLECTIONS.subscriptions}/${id}`, mustNotExist: true, data: { id, userId: actor.id, months, priceKobo: price, startsAt: cur && cur.getTime() > now.getTime() ? cur : now, expiresAt, createdAt: now } });
      return { expiresAt, balanceKobo: w.balanceKobo };
    });
  } catch (e) {
    if (e instanceof InsufficientFundsError) throw new HttpError(400, "Insufficient Balance, Add Funds to Your Account");
    throw e;
  }
  await notify(ctx, actor.id, { type: "pq", title: "Past Questions unlocked", body: `${formatNaira(price)} paid. You have access until ${done.expiresAt.toLocaleDateString("en-NG", { timeZone: "Africa/Lagos", day: "numeric", month: "long", year: "numeric" })}.`, link: "/dashboard?tab=practice" });
  return { expiresAt: done.expiresAt.toISOString(), balanceKobo: done.balanceKobo };
}

const shuffle = <T,>(a: T[]) => { for (let i = a.length - 1; i > 0; i--) { const j = Math.floor(Math.random() * (i + 1)); [a[i], a[j]] = [a[j], a[i]]; } return a; };
async function pickRandom(ctx: Ctx, body: string, subject: string, year: number | undefined, n: number): Promise<number[]> {
  const base: [string, "==", unknown][] = [["body", "==", body], ["subject", "==", subject], ["status", "==", "published"], ...(year ? ([["year", "==", year]] as [string, "==", unknown][]) : [])];
  const r = Math.random();
  const up = await ctx.fs.query<Question>(PQ_COLLECTIONS.questions, { where: [...base, ["rnd", ">=", r]], orderBy: [["rnd", "asc"]], limit: n });
  const rest = up.length < n ? await ctx.fs.query<Question>(PQ_COLLECTIONS.questions, { where: [...base, ["rnd", "<", r]], orderBy: [["rnd", "asc"]], limit: n - up.length }) : [];
  return [...up, ...rest].map((d) => d.data.id);
}

export async function startAttempt(ctx: Ctx, actor: Actor, input: { body: PqBody; mode: PqMode; subjects: string[]; year?: number; count: number; timed: boolean }) {
  await requirePqSubscription(ctx, actor);
  let perSubject: number;
  let limitSeconds: number | null;
  if (input.mode === "mock") {
    const problem = checkMockSubjects(input.body, input.subjects);
    if (problem) throw new HttpError(400, problem);
    const plan = mockPlan(input.body, input.subjects.length);
    perSubject = plan.perSubject;
    limitSeconds = plan.minutes * 60;
  } else {
    if (input.subjects.length !== 1) throw new HttpError(400, "Practice is one subject at a time.");
    perSubject = input.count;
    limitSeconds = input.timed ? practiceMinutes(input.count) * 60 : null;
  }
  const ids: number[] = [];
  for (const subject of input.subjects) {
    const got = shuffle(await pickRandom(ctx, input.body, subject, input.year, perSubject));
    if (got.length < MIN_QUESTIONS_FOR_ATTEMPT) {
      throw new HttpError(400, `There aren't enough ${subject} questions for ${bodyLabel(input.body)}${input.year ? ` ${input.year}` : ""} yet. Try another subject${input.year ? " or all years" : ""}.`);
    }
    ids.push(...got);
  }
  return ctx.fs.transaction(async (tx) => {
    const id = await nextNumericId(tx, "pqAttempts");
    tx.write({ type: "set", path: `${PQ_COLLECTIONS.attempts}/${id}`, mustNotExist: true, data: { id, userId: actor.id, body: input.body, mode: input.mode, subjects: input.subjects, year: input.year ?? null, questionIds: ids, answers: [], limitSeconds, total: ids.length, correct: null, result: null, startedAt: new Date(), submittedAt: null } satisfies AttemptDoc });
    return { attemptId: id };
  });
}

const loadQuestions = async (ctx: Ctx, ids: number[]) =>
  (await Promise.all(ids.map((id) => ctx.fs.get<Question>(`${PQ_COLLECTIONS.questions}/${id}`)))).filter((q): q is NonNullable<typeof q> => !!q).map((q) => q.data);

// Marks an attempt and stores the result (inside the caller's transaction check that it was not submitted yet).
function finalize(tx: Tx, a: AttemptDoc, qs: Question[], answers: (number | null)[]): AttemptScore {
  const score = scoreAttempt(qs.map((q) => ({ subject: q.subject, correctIndex: q.correctIndex })), answers, a.body);
  tx.write({ type: "update", path: `${PQ_COLLECTIONS.attempts}/${a.id}`, data: { answers, submittedAt: new Date(), correct: score.correct, result: score } });
  return score;
}
const settle = async (ctx: Ctx, a: AttemptDoc, answers: (number | null)[]) => {
  const qs = await loadQuestions(ctx, a.questionIds);
  await ctx.fs.transaction(async (tx) => {
    const cur = (await tx.get<AttemptDoc>(`${PQ_COLLECTIONS.attempts}/${a.id}`))!.data;
    if (!cur.submittedAt) finalize(tx, cur, qs, answers);
  });
};

// One attempt. While it runs the student gets the questions only; correct answers and reasons come after submission or time-out.
export async function getAttempt(ctx: Ctx, actor: Actor, id: number): Promise<PqAttemptView> {
  let a = (await ctx.fs.get<AttemptDoc>(`${PQ_COLLECTIONS.attempts}/${id}`))?.data;
  if (!a || a.userId !== actor.id) throw new HttpError(404, "Attempt not found");
  if (!a.submittedAt && !withinTime(a.startedAt, a.limitSeconds)) {
    await settle(ctx, a, cleanAnswers(a.answers, a.total));
    a = (await ctx.fs.get<AttemptDoc>(`${PQ_COLLECTIONS.attempts}/${id}`))!.data;
  }
  const submitted = a.submittedAt !== null;
  if (!submitted) await requirePqSubscription(ctx, actor);
  const qs = await loadQuestions(ctx, a.questionIds);
  return {
    id: a.id, body: a.body as PqBody, mode: a.mode as PqMode, subjects: a.subjects, startedAt: a.startedAt.toISOString(), limitSeconds: a.limitSeconds,
    secondsLeft: submitted ? null : secondsLeft(a.startedAt, a.limitSeconds), submitted, answers: cleanAnswers(a.answers, qs.length),
    questions: qs.map((q) => ({ id: q.id, subject: q.subject, year: q.year, question: q.question, options: q.options, ...(submitted ? { correctIndex: q.correctIndex, explanation: q.explanation } : {}) })),
    score: submitted ? (a.result ?? null) : null,
  };
}

// Keeps the answers so far, so a dropped connection doesn't lose them.
export async function saveAnswers(ctx: Ctx, actor: Actor, id: number, answers: unknown[]) {
  await requirePqSubscription(ctx, actor);
  const a = (await ctx.fs.get<AttemptDoc>(`${PQ_COLLECTIONS.attempts}/${id}`))?.data;
  if (!a || a.userId !== actor.id) throw new HttpError(404, "Attempt not found");
  if (a.submittedAt) throw new HttpError(409, "This attempt was already submitted.");
  if (!withinTime(a.startedAt, a.limitSeconds)) throw new HttpError(409, "Time is up for this attempt.");
  await ctx.fs.commit([{ type: "update", path: `${PQ_COLLECTIONS.attempts}/${id}`, data: { answers: cleanAnswers(answers, a.total) } }]);
  return { ok: true as const };
}

// The server does the marking. If time ran out long ago, only the answers saved earlier count.
export async function submitAttempt(ctx: Ctx, actor: Actor, id: number, answers: unknown[]) {
  const a = (await ctx.fs.get<AttemptDoc>(`${PQ_COLLECTIONS.attempts}/${id}`))?.data;
  if (!a || a.userId !== actor.id) throw new HttpError(404, "Attempt not found");
  if (!a.submittedAt) await settle(ctx, a, withinTime(a.startedAt, a.limitSeconds) ? cleanAnswers(answers, a.total) : cleanAnswers(a.answers, a.total));
  return { ok: true as const };
}
