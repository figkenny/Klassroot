// Quiz competitions, player side: enter, play a timed round, play a knockout match, see standings and your own bracket.
// (Running a competition - rounds, brackets, prizes - is the admin side and is ported with the admin group.)
// Documents: quizCompetitions/{id}, quizEntries/{competition}_{user}, quizAttempts/{competition}_{user}_{stage},
// quizQuestions/{id}, quizRounds/{id}, quizMatches/{id}, quizBrackets/{competition}, quizRankings/{competition}_{entry}.
import { HttpError } from "../helpers/HttpError";
import { PLAY_STAGES, computeQuizPayouts, poolPercentFor } from "../helpers/quizRules";
import type { MatchLine, OutputType as MyBracket } from "../endpoints/quiz/my_bracket_GET.schema";
import { getUsers } from "./aliases";
import { C } from "./collections";
import type { Ctx } from "./context";
import { nextNumericId } from "./counters";
import { InsufficientFundsError, applyLedger } from "./money";

type Comp = {
  id: number; title: string; description: string; entryFeeKobo: number; sponsored: boolean; sponsorId: number | null; sponsorName: string | null; sponsorLogoUrl: string | null;
  stage: string; roundOpen: boolean; format: string; seeded: boolean; enrolmentClosedAt: Date | null; enrolmentCount: number; secondsPerRound: number; groupSize: number;
  advancePerState: number; quarterAdvance: number; semiAdvance: number; totalCollectedKobo: number;
};
type Entry = { id: number; competitionId: number; userId: number; paidKobo: number; active: boolean; groupNo: number | null; finalPosition: number | null; prizeKobo: number; state?: string };
type Attempt = { competitionId: number; userId: number; stage: string; startedAt: Date; submittedAt: Date | null; score: number; timeMs: number | null };
type Question = { id: number; competitionId: number; stage: string; question: string; options: string[]; correctIndex: number };
type Round = { id: number; competitionId: number; key: string; label: string; status: string; position: number; poolStage: string };
type Match = {
  id: number; competitionId: number; roundId: number; isBye: boolean; status: string; aEntryId: number | null; bEntryId: number | null; aSource: string; bSource: string;
  aStartedAt: Date | null; bStartedAt: Date | null; aSubmittedAt: Date | null; bSubmittedAt: Date | null; aScore: number | null; bScore: number | null; aTimeMs: number | null; bTimeMs: number | null;
  winnerEntryId: number | null; decidedBy: string | null;
};
const entryPath = (c: number, u: number) => `${C.quizEntries}/${c}_${u}`;
const LATE_GRACE_MS = 15_000;

export async function joinCompetition(ctx: Ctx, actor: { id: number; role: string }, competitionId: number) {
  if (actor.role === "admin") throw new HttpError(400, "Admins cannot enter competitions.");
  try {
    await ctx.fs.transaction(async (tx) => {
      const compDoc = await tx.get<Comp>(`${C.quizCompetitions}/${competitionId}`);
      if (!compDoc) throw new HttpError(404, "Competition not found.");
      const comp = compDoc.data;
      if (comp.stage !== "registration") throw new HttpError(400, "Registration for this competition is closed.");
      if (await tx.get(entryPath(comp.id, actor.id))) throw new HttpError(400, "You have already entered this competition.");
      const paid = comp.sponsored ? 0 : comp.entryFeeKobo;
      if (comp.sponsored && comp.sponsorId === actor.id) throw new HttpError(400, "You sponsor this quiz, so you can't also enter it.");
      if (paid > 0) await applyLedger(tx, [{ userId: actor.id, kind: "quiz_entry", amountKobo: -paid, note: `Quiz entry: ${comp.title}`.slice(0, 120) }]);
      const id = await nextNumericId(tx, "quizEntries");
      tx.write({ type: "set", path: entryPath(comp.id, actor.id), mustNotExist: true, data: { id, competitionId: comp.id, userId: actor.id, paidKobo: paid, active: true, groupNo: null, finalPosition: null, prizeKobo: 0, state: "", createdAt: new Date() } satisfies Entry & { createdAt: Date } });
      if (paid > 0) tx.write({ type: "update", path: compDoc.path, data: { totalCollectedKobo: comp.totalCollectedKobo + paid } });
    });
  } catch (e) {
    if (e instanceof InsufficientFundsError) throw new HttpError(400, "Insufficient Balance, Add Funds to Your Account");
    throw e;
  }
  return { ok: true as const };
}

export async function listCompetitions(ctx: Ctx, actor: { id: number }) {
  const comps = (await ctx.fs.query<Comp>(C.quizCompetitions, { orderBy: [["id", "desc"]], limit: 30 })).map((d) => d.data);
  const cards = await Promise.all(comps.map(async (c) => {
    const [count, me, attempts, winnerRows] = await Promise.all([
      ctx.fs.aggregate(C.quizEntries, { where: [["competitionId", "==", c.id]] }, [{ alias: "n", count: true }]),
      ctx.fs.get<Entry>(entryPath(c.id, actor.id)),
      ctx.fs.query<Attempt>(C.quizAttempts, { where: [["competitionId", "==", c.id], ["userId", "==", actor.id]], limit: 10 }),
      c.stage === "completed" ? ctx.fs.query<Entry>(C.quizEntries, { where: [["competitionId", "==", c.id], ["finalPosition", "<=", 10]], orderBy: [["finalPosition", "asc"]], limit: 10 }) : Promise.resolve([]),
    ]);
    const qCounts: Record<string, number> = {};
    if (c.stage !== "completed") await Promise.all(PLAY_STAGES.map(async (st) => { const n = (await ctx.fs.aggregate(C.quizQuestions, { where: [["competitionId", "==", c.id], ["stage", "==", st]] }, [{ alias: "n", count: true }])).n; if (n) qCounts[st] = n; }));
    const users = await getUsers(ctx, winnerRows.map((w) => w.data.userId));
    const pay = computeQuizPayouts(c.totalCollectedKobo, Array.from({ length: 10 }, (_, i) => i + 1), poolPercentFor(c.sponsored));
    const e = me?.data;
    return {
      id: c.id, title: c.title, description: c.description, entryFeeKobo: c.entryFeeKobo, sponsored: c.sponsored, sponsorName: c.sponsored ? c.sponsorName : null, sponsorLogoUrl: c.sponsored ? c.sponsorLogoUrl : null,
      stage: c.stage, roundOpen: c.roundOpen, format: c.format, seeded: c.seeded, enrolmentClosed: c.enrolmentClosedAt !== null, confirmedCount: c.enrolmentCount, secondsPerRound: c.secondsPerRound,
      groupSize: c.groupSize, advancePerState: c.advancePerState, quarterAdvance: c.quarterAdvance, semiAdvance: c.semiAdvance, entryCount: count.n, totalCollectedKobo: c.totalCollectedKobo,
      poolKobo: pay.poolKobo, firstKobo: pay.prizes[1] ?? 0, secondKobo: pay.prizes[2] ?? 0, thirdKobo: pay.prizes[3] ?? 0, questionCounts: qCounts,
      mine: e ? { groupNo: e.groupNo, active: e.active, finalPosition: e.finalPosition, prizeKobo: e.prizeKobo, played: attempts.filter((a) => a.data.submittedAt).map((a) => a.data.stage) } : null,
      winners: winnerRows.map((w) => ({ position: w.data.finalPosition ?? 0, name: users.get(w.data.userId)?.displayName ?? "Member", state: w.data.groupNo ? `Group ${w.data.groupNo}` : "", prizeKobo: w.data.prizeKobo })),
    };
  }));
  return { competitions: cards };
}

const stageQuestions = async (ctx: Ctx, competitionId: number, stage: string) =>
  (await ctx.fs.query<Question>(C.quizQuestions, { where: [["competitionId", "==", competitionId], ["stage", "==", stage]], orderBy: [["id", "asc"]], limit: 500 })).map((d) => d.data);
const markScore = (qs: Question[], answers: { questionId: number; choice: number }[], elapsed: number, limitMs: number) =>
  elapsed > limitMs + LATE_GRACE_MS ? 0 : qs.filter((q) => answers.some((a) => a.questionId === q.id && a.choice === q.correctIndex)).length;

// One timed attempt per student per round. Answers are marked on the server; correct answers never reach the phone.
export async function playRound(ctx: Ctx, actor: { id: number }, input: { action: "start"; competitionId: number } | { action: "submit"; competitionId: number; answers: { questionId: number; choice: number }[] }) {
  const comp = (await ctx.fs.get<Comp>(`${C.quizCompetitions}/${input.competitionId}`))?.data;
  if (!comp || !comp.roundOpen || !(PLAY_STAGES as readonly string[]).includes(comp.stage)) throw new HttpError(400, "This round is not open right now.");
  const entry = (await ctx.fs.get<Entry>(entryPath(comp.id, actor.id)))?.data;
  if (!entry?.active) throw new HttpError(403, "You are not taking part in this round.");
  const limitMs = comp.secondsPerRound * 1000;
  const path = `${C.quizAttempts}/${comp.id}_${actor.id}_${comp.stage}`;
  if (input.action === "start") {
    const attempt = await ctx.fs.transaction(async (tx) => {
      const ex = await tx.get<Attempt>(path);
      if (ex) return ex.data;
      const fresh: Attempt = { competitionId: comp.id, userId: actor.id, stage: comp.stage, startedAt: new Date(), submittedAt: null, score: 0, timeMs: null };
      tx.write({ type: "set", path, mustNotExist: true, data: fresh });
      return fresh;
    });
    if (attempt.submittedAt) throw new HttpError(400, "You have already played this round.");
    const left = limitMs - (Date.now() - attempt.startedAt.getTime());
    if (left <= 0) throw new HttpError(400, "Your time for this round has ended.");
    const qs = await stageQuestions(ctx, comp.id, comp.stage);
    return { questions: qs.map((q) => ({ id: q.id, question: q.question, options: q.options })), secondsLeft: Math.floor(left / 1000) };
  }
  const qs = await stageQuestions(ctx, comp.id, comp.stage);
  return ctx.fs.transaction(async (tx) => {
    const a = await tx.get<Attempt>(path);
    if (!a || a.data.submittedAt) throw new HttpError(400, "No active attempt to submit.");
    const elapsed = Date.now() - a.data.startedAt.getTime();
    const score = markScore(qs, input.answers, elapsed, limitMs);
    tx.write({ type: "update", path, data: { submittedAt: new Date(), score, timeMs: Math.min(elapsed, limitMs) } });
    return { score, total: qs.length };
  });
}

// Live scoreboard for the latest round played. Admins always see it; students only after they have submitted that round.
export async function standings(ctx: Ctx, actor: { id: number; role: string }, competitionId: number) {
  const all = (await ctx.fs.query<Attempt>(C.quizAttempts, { where: [["competitionId", "==", competitionId]], limit: 5000 })).map((d) => d.data);
  if (!all.length) return { stage: null as string | null, rows: [] as { rank: number; name: string; groupNo: number | null; score: number; timeMs: number | null; finished: boolean }[] };
  const stage = all.reduce((a, b) => (b.startedAt > a.startedAt ? b : a)).stage;
  const inStage = all.filter((a) => a.stage === stage);
  if (actor.role !== "admin" && !inStage.some((a) => a.userId === actor.id && a.submittedAt)) throw new HttpError(403, "Finish the round to see the standings.");
  const users = await getUsers(ctx, inStage.map((a) => a.userId));
  const entries = new Map((await Promise.all(inStage.map((a) => ctx.fs.get<Entry>(entryPath(competitionId, a.userId))))).filter((e): e is NonNullable<typeof e> => !!e).map((e) => [e.data.userId, e.data]));
  const rows = inStage
    .map((a) => ({ name: users.get(a.userId)?.displayName ?? "Member", groupNo: entries.get(a.userId)?.groupNo ?? null, score: a.score, timeMs: a.timeMs, finished: a.submittedAt !== null }))
    .sort((a, b) => Number(b.finished) - Number(a.finished) || b.score - a.score || (a.timeMs ?? 1e12) - (b.timeMs ?? 1e12));
  return { stage: stage as string | null, rows: rows.slice(0, 100).map((r, i) => ({ rank: i + 1, ...r })) };
}

const myMatches = async (ctx: Ctx, competitionId: number, entryId: number, roundId?: number) => {
  const base: [string, "==", unknown][] = [["competitionId", "==", competitionId], ...(roundId ? ([["roundId", "==", roundId]] as [string, "==", unknown][]) : [])];
  const [a, b] = await Promise.all([ctx.fs.query<Match>(C.quizMatches, { where: [...base, ["aEntryId", "==", entryId]], limit: 20 }), ctx.fs.query<Match>(C.quizMatches, { where: [...base, ["bEntryId", "==", entryId]], limit: 20 })]);
  return [...a, ...b].map((d) => ({ path: d.path, m: d.data }));
};

// A head-to-head knockout match: same questions, same clock, server-side marking, one timed attempt per player per match.
export async function playMatch(ctx: Ctx, actor: { id: number }, input: { action: "start"; competitionId: number } | { action: "submit"; competitionId: number; answers: { questionId: number; choice: number }[] }) {
  const comp = (await ctx.fs.get<Comp>(`${C.quizCompetitions}/${input.competitionId}`))?.data;
  if (!comp || comp.format !== "knockout" || comp.stage !== "knockout" || !comp.roundOpen) throw new HttpError(400, "No knockout round is open right now.");
  const entry = (await ctx.fs.get<Entry>(entryPath(comp.id, actor.id)))?.data;
  if (!entry) throw new HttpError(403, "You are not taking part in this competition.");
  const round = (await ctx.fs.query<Round>(C.quizRounds, { where: [["competitionId", "==", comp.id], ["status", "==", "open"]], limit: 1 }))[0]?.data;
  if (!round) throw new HttpError(400, "No knockout round is open right now.");
  const found = (await myMatches(ctx, comp.id, entry.id, round.id)).find((x) => !x.m.isBye);
  if (!found || found.m.status === "closed") throw new HttpError(403, "You don't have a match in this round.");
  const side = found.m.aEntryId === entry.id ? "a" : "b";
  const limitMs = comp.secondsPerRound * 1000;
  const k = (f: string) => `${side}${f}`;
  if (input.action === "start") {
    const startedAt = await ctx.fs.transaction(async (tx) => {
      const cur = (await tx.get<Match>(found.path))!.data as unknown as Record<string, Date | null>;
      if (cur[k("SubmittedAt")]) throw new HttpError(400, "You have already played this match.");
      if (cur[k("StartedAt")]) return cur[k("StartedAt")] as Date;
      const now = new Date();
      tx.write({ type: "update", path: found.path, data: { [k("StartedAt")]: now } });
      return now;
    });
    const left = limitMs - (Date.now() - startedAt.getTime());
    if (left <= 0) throw new HttpError(400, "Your time for this match has ended.");
    const qs = await stageQuestions(ctx, comp.id, round.poolStage);
    return { questions: qs.map((q) => ({ id: q.id, question: q.question, options: q.options })), secondsLeft: Math.floor(left / 1000), roundLabel: round.label };
  }
  const qs = await stageQuestions(ctx, comp.id, round.poolStage);
  return ctx.fs.transaction(async (tx) => {
    const cur = (await tx.get<Match>(found.path))!.data as unknown as Record<string, Date | null>;
    const startedAt = cur[k("StartedAt")];
    if (!startedAt || cur[k("SubmittedAt")]) throw new HttpError(400, "No active attempt to submit.");
    const elapsed = Date.now() - startedAt.getTime();
    const score = markScore(qs, input.answers, elapsed, limitMs);
    tx.write({ type: "update", path: found.path, data: { [k("SubmittedAt")]: new Date(), [k("Score")]: score, [k("TimeMs")]: Math.min(elapsed, limitMs) } });
    return { score, total: qs.length };
  });
}

type Ranking = { rank: number; score: number; timeMs: number | null; played: boolean; tieNote: string | null; qualification: string; seed: number | null };
// What a participant sees of their own place in a knockout: rank, qualification and every match they are drawn in. Opponents' scores stay hidden until a match closes.
export async function myBracket(ctx: Ctx, actor: { id: number }, competitionId: number): Promise<MyBracket> {
  const entry = (await ctx.fs.get<Entry>(entryPath(competitionId, actor.id)))?.data;
  if (!entry) return { bracketReady: false, mine: null, matches: [], status: "not_entered" };
  const [bracket, ranking] = await Promise.all([ctx.fs.get<{ participantCount: number }>(`${C.quizBrackets}/${competitionId}`), ctx.fs.get<Ranking>(`${C.quizRankings}/${competitionId}_${entry.id}`)]);
  if (!bracket || !ranking) {
    const comp = (await ctx.fs.get<Comp>(`${C.quizCompetitions}/${competitionId}`))?.data;
    return { bracketReady: false, mine: null, matches: [], status: comp?.stage === "state_round" ? "qualifying" : "waiting_bracket" };
  }
  const rounds = (await ctx.fs.query<Round>(C.quizRounds, { where: [["competitionId", "==", competitionId]], orderBy: [["position", "asc"]], limit: 20 })).map((d) => d.data);
  const roundById = new Map(rounds.map((r) => [r.id, r]));
  const mine = (await myMatches(ctx, competitionId, entry.id)).map((x) => x.m);
  const oppIds = mine.map((m) => (m.aEntryId === entry.id ? m.bEntryId : m.aEntryId)).filter((x): x is number => x !== null);
  const oppEntries = oppIds.length ? await ctx.fs.query<Entry>(C.quizEntries, { where: [["competitionId", "==", competitionId], ["id", "in", oppIds.slice(0, 30)]], limit: 30 }) : [];
  const users = await getUsers(ctx, oppEntries.map((e) => e.data.userId));
  const nameOf = new Map(oppEntries.map((e) => [e.data.id, users.get(e.data.userId)?.displayName ?? "Opponent"]));
  const lines = mine
    .map((m): MatchLine | null => {
      const r = roundById.get(m.roundId);
      if (!r) return null;
      const isA = m.aEntryId === entry.id;
      const oppId = isA ? m.bEntryId : m.aEntryId;
      const yourSubmitted = isA ? m.aSubmittedAt : m.bSubmittedAt;
      const base = { roundLabel: r.label, roundStatus: r.status, isPreliminary: r.key === "preliminary", decidedBy: m.decidedBy };
      if (m.isBye) return { ...base, opponent: "Bye", state: "bye" as const, yourScore: null, theirScore: null } as MatchLine;
      const opponent = oppId ? (nameOf.get(oppId) ?? "Opponent") : isA ? m.bSource : m.aSource;
      if (m.status === "closed") return { ...base, opponent, state: m.winnerEntryId === entry.id ? ("won" as const) : ("lost" as const), yourScore: isA ? m.aScore : m.bScore, theirScore: isA ? m.bScore : m.aScore } as MatchLine;
      const state = !oppId ? ("waiting" as const) : yourSubmitted ? ("played" as const) : ("to_play" as const);
      return { ...base, opponent, state, yourScore: yourSubmitted ? (isA ? m.aScore : m.bScore) : null, theirScore: null } as MatchLine;
    })
    .filter((x): x is MatchLine => x !== null);
  const order = new Map(rounds.map((r) => [r.label, r.position]));
  lines.sort((a, b) => (order.get(a.roundLabel) ?? 0) - (order.get(b.roundLabel) ?? 0));
  const finalClosed = rounds.length > 0 && rounds[rounds.length - 1].status === "closed";
  const status: MyBracket["status"] = finalClosed && entry.finalPosition === 1 ? "champion" : entry.active ? "in_bracket" : "eliminated";
  const rk = ranking.data;
  return { bracketReady: true, mine: { rank: rk.rank, of: bracket.data.participantCount, score: rk.score, timeMs: rk.timeMs, played: rk.played, tieNote: rk.tieNote, qualification: rk.qualification as "direct" | "bye" | "preliminary", seed: rk.seed, openingRound: rounds.find((r) => r.key !== "preliminary")?.label ?? "" }, matches: lines, status };
}
