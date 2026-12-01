// Admin: running quiz competitions. Create one, add questions, close enrolment, run the qualifying round, build the knockout
// bracket, open and close each round, pay the prizes, cancel (refunds) or delete.
//
// A competition can have thousands of players, and one Firestore commit holds at most 500 writes, so the big steps (building the
// bracket, closing a round, paying refunds) run in several commits. Each commit is safe to repeat: documents get fixed IDs, money
// uses fixed ledger IDs, and a half-finished step is simply continued the next time the admin presses the same button.
import { HttpError } from "../helpers/HttpError";
import { computeQuizPayouts, poolPercentFor, stageLabel } from "../helpers/quizRules";
import { decideMatch, makeRng, orderPlacings, planBracket, poolStageFor, rankEntries, shuffled, type RankInput, type SlotSource } from "../helpers/quizBracket";
import { auditWrite } from "./audit";
import { C } from "./collections";
import type { Ctx } from "./context";
import { getUsers } from "./aliases";
import { nextNumericId } from "./counters";
import { randomHex } from "./crypto";
import type { WriteOp } from "./firestore";
import { DuplicateLedgerError, applyLedger } from "./money";
import { notificationWrite } from "./notify";

type Actor = { id: number };
export type Notice = { userId: number; title: string; body: string };
type Stage = "state_round" | "quarter_final" | "semi_final" | "final";
type Comp = {
  id: number; title: string; description: string; entryFeeKobo: number; sponsored: boolean; sponsorId: number | null; sponsorFundKobo?: number; sponsorRefunded?: boolean;
  stage: string; roundOpen: boolean; format: string; seeded: boolean; enrolmentClosedAt: Date | null; enrolmentCount: number | null; secondsPerRound: number; groupSize: number;
  advancePerState: number; quarterAdvance: number; semiAdvance: number; totalCollectedKobo: number;
};
type Entry = { id: number; competitionId: number; userId: number; paidKobo: number; active: boolean; groupNo: number | null; finalPosition: number | null; prizeKobo: number; refunded?: boolean };
type Round = { id: number; competitionId: number; key: string; label: string; status: string; position: number; entrants: number; poolStage: string; closingAt?: Date | null };
type Match = {
  id: number; competitionId: number; roundId: number; matchNo: number; isBye: boolean; status: string; aEntryId: number | null; bEntryId: number | null; aSource: string; bSource: string;
  aSubmittedAt: Date | null; bSubmittedAt: Date | null; aScore: number | null; bScore: number | null; aTimeMs: number | null; bTimeMs: number | null;
  winnerEntryId: number | null; decidedBy: string | null; nextMatchId: number | null; nextSlot: "a" | "b" | null;
};
type Bracket = { competitionId: number; status: string; rngSeed: string; roundIdBase: number; matchIdBase: number; participantCount: number };

const compPath = (id: number) => `${C.quizCompetitions}/${id}`;
const chunk = <T,>(items: T[], size: number): T[][] => Array.from({ length: Math.ceil(items.length / size) }, (_, i) => items.slice(i * size, i * size + size));
const ok = (message: string) => ({ ok: true as const, message });
const entriesOf = async (ctx: Ctx, competitionId: number) => (await ctx.fs.query<Entry>(C.quizEntries, { where: [["competitionId", "==", competitionId]], limit: 20000 })).map((d) => d.data);
const entryPath = (e: Pick<Entry, "competitionId" | "userId">) => `${C.quizEntries}/${e.competitionId}_${e.userId}`;

async function getComp(ctx: Ctx, id: number): Promise<Comp> {
  const c = (await ctx.fs.get<Comp>(compPath(id)))?.data;
  if (!c) throw new HttpError(404, "Competition not found.");
  return c;
}
// Messages to players: saved as notifications, in groups, after the competition work has been committed.
export async function sendNotices(ctx: Ctx, notices: Notice[]): Promise<void> {
  try {
    for (const part of chunk(notices, 400)) await ctx.fs.commit(part.map((n) => notificationWrite(n.userId, { type: "quiz", title: n.title.slice(0, 100), body: n.body.slice(0, 300), link: "/quiz" })));
  } catch (e) {
    console.error("quiz notices failed", e);
  }
}
// Sets aside a block of numbers for a counter so several documents can be given fixed IDs up front.
async function reserveIds(ctx: Ctx, name: string, count: number): Promise<number> {
  return ctx.fs.transaction(async (tx) => {
    const start = (await tx.get<{ next: number }>(`counters/${name}`))?.data.next ?? 1;
    tx.write({ type: "set", path: `counters/${name}`, data: { next: start + count } });
    return start;
  });
}
const writeAll = async (ctx: Ctx, ops: WriteOp[]) => { for (const part of chunk(ops, 400)) await ctx.fs.commit(part); };

// "question | option A | option B | option C | option D | number of the right option"
const parseLine = (raw: string): { question: string; options: string[]; correctIndex: number } | null => {
  const p = raw.split("|").map((x) => x.trim());
  const correctIndex = Number(p[p.length - 1]) - 1;
  const options = p.slice(1, -1);
  if (p.length < 4 || options.length > 6 || !Number.isInteger(correctIndex) || correctIndex < 0 || correctIndex >= options.length || !p[0] || options.some((o) => !o)) return null;
  return { question: p[0], options, correctIndex };
};
const stageUsed = async (ctx: Ctx, competitionId: number, stage: string) => (await ctx.fs.query(C.quizAttempts, { where: [["competitionId", "==", competitionId], ["stage", "==", stage]], limit: 1 })).length > 0;

export type QuizInput =
  | { action: "create"; title: string; description: string; entryFeeNaira: number; secondsPerRound: number; advancePerState: number; groupSize: number; quarterAdvance: number; semiAdvance: number; seeded: boolean }
  | { action: "add_questions"; competitionId: number; stage: Stage; lines: string }
  | { action: "open_round" | "close_round" | "cancel" | "delete"; competitionId: number }
  | { action: "delete_question"; questionId: number }
  | { action: "update_question"; questionId: number; line: string }
  | { action: "update_settings"; competitionId: number; secondsPerRound: number; groupSize: number; advancePerState: number; quarterAdvance: number; semiAdvance: number; seeded?: boolean };

export async function quizAction(ctx: Ctx, actor: Actor, input: QuizInput) {
  switch (input.action) {
    case "create": {
      const now = new Date();
      const id = await ctx.fs.transaction(async (tx) => {
        const n = await nextNumericId(tx, "quizCompetitions");
        tx.write({ type: "set", path: compPath(n), mustNotExist: true, data: {
          id: n, title: input.title, description: input.description, entryFeeKobo: input.entryFeeNaira * 100, secondsPerRound: input.secondsPerRound, advancePerState: input.advancePerState, groupSize: input.groupSize,
          quarterAdvance: input.quarterAdvance, semiAdvance: input.semiAdvance, seeded: input.seeded, createdBy: actor.id, createdAt: now, stage: "registration", roundOpen: false, format: "knockout",
          sponsored: false, sponsorId: null, sponsorName: null, sponsorLogoUrl: null, sponsorFundKobo: 0, enrolmentClosedAt: null, enrolmentCount: null, totalCollectedKobo: 0, prizePoolKobo: 0, adminShareKobo: 0, completedAt: null,
        } });
        tx.write(auditWrite({ actorId: actor.id, action: "quiz_create", targetType: "quiz", targetId: n, detail: input.title }));
        return n;
      });
      void id;
      return ok("Competition created. Add questions for the Qualifying round and the knockout rounds. When registration is done, close enrolment and the bracket is built automatically after the qualifying round.");
    }
    case "add_questions": {
      const rows = input.lines.split("\n").map((l) => l.trim()).filter(Boolean).map((raw, i) => {
        const q = parseLine(raw);
        if (!q) throw new HttpError(400, `Line ${i + 1} is not valid. Use: question | option A | option B | option C | option D | number of the right option`);
        return q;
      });
      await getComp(ctx, input.competitionId);
      for (const part of chunk(rows, 100)) {
        await ctx.fs.transaction(async (tx) => {
          for (const q of part) {
            const id = await nextNumericId(tx, "quizQuestions");
            tx.write({ type: "set", path: `${C.quizQuestions}/${id}`, mustNotExist: true, data: { id, competitionId: input.competitionId, stage: input.stage, ...q, createdAt: new Date() } });
          }
        });
      }
      return ok(`${rows.length} question(s) added to the ${stageLabel[input.stage]}.`);
    }
    case "delete_question":
    case "update_question": {
      const q = await ctx.fs.get<{ competitionId: number; stage: string }>(`${C.quizQuestions}/${input.questionId}`);
      if (!q) throw new HttpError(404, "Question not found.");
      if (await stageUsed(ctx, q.data.competitionId, q.data.stage)) throw new HttpError(400, "Students have already played this round, so its questions are locked.");
      if (input.action === "delete_question") { await ctx.fs.delete(q.path); return ok("Question deleted."); }
      const parsed = parseLine(input.line);
      if (!parsed) throw new HttpError(400, "Use: question | option A | option B | option C | option D | number of the right option");
      await ctx.fs.update(q.path, parsed);
      return ok("Question updated.");
    }
    case "update_settings": {
      const c = await getComp(ctx, input.competitionId);
      if (c.stage !== "registration" && c.stage !== "enrolment_closed") throw new HttpError(400, "Settings can only be changed before the first round opens.");
      await ctx.fs.update(compPath(c.id), { secondsPerRound: input.secondsPerRound, groupSize: input.groupSize, advancePerState: input.advancePerState, quarterAdvance: input.quarterAdvance, semiAdvance: input.semiAdvance, ...(input.seeded === undefined ? {} : { seeded: input.seeded }) });
      return ok("Settings saved.");
    }
    case "delete": return deleteCompetition(ctx, actor, input.competitionId);
    case "cancel": return cancelCompetition(ctx, actor, input.competitionId);
    case "open_round":
    case "close_round": {
      const c = await getComp(ctx, input.competitionId);
      if (c.format === "knockout") throw new HttpError(400, "This competition runs on the knockout bracket. Use the enrolment and bracket controls instead.");
      throw new HttpError(400, "Competitions in the old group format can't be run any more. Cancel it to refund everyone.");
    }
  }
}

async function deleteCompetition(ctx: Ctx, actor: Actor, id: number) {
  const comp = await getComp(ctx, id);
  if (comp.sponsored) throw new HttpError(400, "This quiz holds a sponsor's money. Cancel it instead so the sponsor is refunded.");
  if ((await ctx.fs.query(C.quizEntries, { where: [["competitionId", "==", id]], limit: 1 })).length) throw new HttpError(400, "Students have enrolled in this competition, so it can't be deleted. Cancel it instead to refund them.");
  if ((await ctx.fs.query(C.quizAttempts, { where: [["competitionId", "==", id]], limit: 1 })).length) throw new HttpError(400, "This competition already has recorded attempts, so it can't be deleted.");
  const paths: string[] = [`${C.quizBrackets}/${id}`];
  for (const c of [C.quizDraws, C.quizMatches, C.quizRounds, C.quizRankings, C.quizQuestions]) paths.push(...(await ctx.fs.query(c, { where: [["competitionId", "==", id]], limit: 20000 })).map((d) => d.path));
  await writeAll(ctx, [...paths.map((path) => ({ type: "delete" as const, path })), { type: "delete", path: compPath(id) }, auditWrite({ actorId: actor.id, action: "quiz_delete", targetType: "quiz", targetId: id, detail: comp.title })]);
  return ok("Competition deleted.");
}

// Everyone gets their entry fee back (and a sponsor their fund). Repeating it never pays anyone twice.
async function cancelCompetition(ctx: Ctx, actor: Actor, id: number) {
  const comp = await getComp(ctx, id);
  if (comp.stage === "completed" || comp.stage === "cancelled") throw new HttpError(400, "This competition is already finished.");
  await ctx.fs.update(compPath(id), { stage: "cancelling", roundOpen: false });
  const notices: Notice[] = [];
  for (const part of chunk(await entriesOf(ctx, id), 100)) {
    await ctx.fs.transaction(async (tx) => {
      const fresh = await Promise.all(part.map((e) => tx.get<Entry>(entryPath(e))));
      const todo = fresh.filter((d): d is NonNullable<typeof d> => !!d && !d.data.refunded);
      const paying = todo.filter((d) => d.data.paidKobo > 0);
      if (paying.length) await applyLedger(tx, paying.map((d) => ({ userId: d.data.userId, kind: "refund" as const, amountKobo: d.data.paidKobo, note: `Quiz cancelled: ${comp.title}`.slice(0, 120), onceId: `quizrefund_${id}_${d.data.id}` })));
      for (const d of todo) {
        tx.write({ type: "update", path: d.path, data: { refunded: true } });
        notices.push({ userId: d.data.userId, title: "Competition cancelled", body: `${comp.title} was cancelled${d.data.paidKobo > 0 ? " and your entry fee was refunded" : ""}.` });
      }
    });
  }
  if (comp.sponsored && comp.sponsorId && (comp.sponsorFundKobo ?? 0) > 0 && !comp.sponsorRefunded) {
    await ctx.fs.transaction(async (tx) => {
      await applyLedger(tx, [{ userId: comp.sponsorId as number, kind: "refund", amountKobo: comp.sponsorFundKobo as number, note: `Sponsored quiz cancelled: ${comp.title}`.slice(0, 120), onceId: `quizsponsorrefund_${id}` }]);
      tx.write({ type: "update", path: compPath(id), data: { sponsorRefunded: true } });
    }).catch((e) => { if (!(e instanceof DuplicateLedgerError)) throw e; });
    notices.push({ userId: comp.sponsorId, title: "Sponsored quiz cancelled", body: `${comp.title} was cancelled and your sponsor fund was returned to your wallet.` });
  }
  await ctx.fs.commit([{ type: "update", path: compPath(id), data: { stage: "cancelled", roundOpen: false } }, auditWrite({ actorId: actor.id, action: "quiz_cancel", targetType: "quiz", targetId: id, detail: comp.title })]);
  await sendNotices(ctx, notices);
  return ok("Competition cancelled and all entry fees refunded.");
}

// ---------------------------------------------------------------------------------------------------------------------------
// Bracket controls
// ---------------------------------------------------------------------------------------------------------------------------
export type BracketInput = { action: "close_enrolment" | "open_round" | "close_round"; competitionId: number } | { action: "set_seeded"; competitionId: number; seeded: boolean };

export async function bracketAction(ctx: Ctx, actor: Actor, input: BracketInput) {
  const comp = await getComp(ctx, input.competitionId);
  if (comp.format !== "knockout") throw new HttpError(400, "This older competition uses the group format and can't be run with the bracket controls.");
  if (comp.stage === "completed" || comp.stage === "cancelled" || comp.stage === "cancelling") throw new HttpError(400, "This competition is already finished.");
  const notices: Notice[] = [];
  let message: string;
  if (input.action === "set_seeded") {
    if ((await ctx.fs.get(`${C.quizBrackets}/${comp.id}`))) throw new HttpError(400, "The bracket already exists, so seeding can't be changed.");
    await ctx.fs.update(compPath(comp.id), { seeded: input.seeded });
    message = input.seeded ? "Seeding is on: higher-ranked participants get byes and the easier draw." : "Seeding is off: places are drawn at random.";
  } else if (input.action === "close_enrolment") {
    if (comp.stage !== "registration") throw new HttpError(400, "Enrolment is already closed.");
    const people = await entriesOf(ctx, comp.id);
    await ctx.fs.commit([
      { type: "update", path: compPath(comp.id), data: { stage: "enrolment_closed", enrolmentClosedAt: new Date(), enrolmentCount: people.length, roundOpen: false } },
      auditWrite({ actorId: actor.id, action: "quiz_close_enrolment", targetType: "quiz", targetId: comp.id, detail: `${people.length} participants` }),
    ]);
    people.forEach((p) => notices.push({ userId: p.userId, title: "Enrolment is closed", body: `${comp.title}: ${people.length} participants are confirmed. The qualifying round comes next.` }));
    message = people.length < 2 ? `Enrolment closed with ${people.length} participant(s). At least 2 are needed to run the competition, so cancel it to refund everyone.` : `Enrolment closed. ${people.length} confirmed participants. Now open the qualifying round.`;
  } else if (input.action === "open_round") {
    if (comp.roundOpen) throw new HttpError(400, "A round is already open.");
    if (comp.stage === "registration") throw new HttpError(400, "Close enrolment first.");
    if (comp.stage === "enrolment_closed") {
      const people = await entriesOf(ctx, comp.id);
      if (people.length < 2) throw new HttpError(400, "At least 2 confirmed participants are needed. Cancel the competition to refund everyone.");
      if (!(await ctx.fs.query(C.quizQuestions, { where: [["competitionId", "==", comp.id], ["stage", "==", "state_round"]], limit: 1 })).length) throw new HttpError(400, "Add questions for the Qualifying round first.");
      await ctx.fs.commit([{ type: "update", path: compPath(comp.id), data: { stage: "state_round", roundOpen: true } }, auditWrite({ actorId: actor.id, action: "quiz_open_round", targetType: "quiz", targetId: comp.id, detail: "qualifying" })]);
      people.forEach((p) => notices.push({ userId: p.userId, title: "Qualifying round is open", body: `${comp.title}: go to the Quiz Arena and play now. Your score decides your place in the bracket.` }));
      message = "The qualifying round is open.";
    } else if (comp.stage === "knockout") {
      const r = await openNextRound(ctx, actor, comp);
      notices.push(...r.notices);
      message = `${r.label} is open.`;
    } else throw new HttpError(400, "There is no round waiting to be opened.");
  } else {
    // close_round. The qualifying round also builds the bracket; if building was interrupted, pressing this again finishes it.
    const resumeBuild = comp.stage === "state_round" && !comp.roundOpen;
    if (!comp.roundOpen && !resumeBuild) throw new HttpError(400, "No round is open.");
    if (comp.stage === "state_round") {
      if (comp.roundOpen) await ctx.fs.update(compPath(comp.id), { roundOpen: false });
      const g = await generateBracket(ctx, comp, actor.id);
      notices.push(...g.notices);
      message = `Qualifying round closed and the bracket is built (${g.summary}). Open the first knockout round when you are ready.`;
    } else if (comp.stage === "knockout") {
      const r = await closeOpenRound(ctx, actor, comp);
      notices.push(...r.notices);
      message = r.message;
    } else throw new HttpError(400, "No round is open.");
  }
  await sendNotices(ctx, notices);
  return ok(message);
}

// The questions a round draws on: its own set, or the qualifying round's when it has none of its own.
async function pickPool(ctx: Ctx, competitionId: number, preferred: string): Promise<string | null> {
  const has = async (stage: string) => (await ctx.fs.query(C.quizQuestions, { where: [["competitionId", "==", competitionId], ["stage", "==", stage]], limit: 1 })).length > 0;
  if (await has(preferred)) return preferred;
  return (await has("state_round")) ? "state_round" : null;
}

// Qualifying round closed: rank everyone, then build the bracket once (never again).
async function generateBracket(ctx: Ctx, comp: Comp, actorId: number): Promise<{ notices: Notice[]; summary: string }> {
  if (!comp.enrolmentClosedAt) throw new HttpError(400, "Close enrolment before building the bracket.");
  const existing = (await ctx.fs.get<Bracket>(`${C.quizBrackets}/${comp.id}`))?.data;
  if (existing && existing.status !== "building") throw new HttpError(409, "The bracket has already been created and cannot be regenerated.");
  const entries = await entriesOf(ctx, comp.id);
  if (entries.length < 2) throw new HttpError(400, "At least 2 confirmed participants are needed for a bracket. Cancel the competition to refund everyone.");
  if (comp.enrolmentCount !== null && comp.enrolmentCount !== entries.length) throw new HttpError(500, "The number of participants changed after enrolment closed. Please contact support.");

  const limitMs = comp.secondsPerRound * 1000;
  const attempts = await ctx.fs.query<{ userId: number; score: number; timeMs: number | null; submittedAt: Date | null }>(C.quizAttempts, { where: [["competitionId", "==", comp.id], ["stage", "==", "state_round"]], limit: 20000 });
  const rows: RankInput[] = entries.map((e) => {
    const a = attempts.map((x) => x.data).find((x) => x.userId === e.userId && x.submittedAt);
    return { entryId: e.id, score: a ? a.score : 0, timeMs: a ? (a.timeMs ?? limitMs) : null, played: !!a };
  });
  const rngSeed = existing?.rngSeed ?? `${comp.id}-${randomHex(8)}`;
  const { ranked, draws } = rankEntries(rows, limitMs, makeRng(`${rngSeed}:rank`));
  const plan = planBracket(entries.length);
  if (!plan) throw new HttpError(400, "At least 2 confirmed participants are needed for a bracket.");

  // seeds: by rank when seeding is on; otherwise shuffled within the direct group and within the preliminary group
  const direct = plan.directQualifiers;
  const seedRng = makeRng(`${rngSeed}:seed`);
  const groupA = ranked.slice(0, direct), groupB = ranked.slice(direct);
  const orderA = comp.seeded ? groupA : shuffled(groupA, seedRng);
  const orderB = comp.seeded ? groupB : shuffled(groupB, seedRng);
  const seedOfEntry = new Map<number, number>();
  orderA.forEach((r, i) => seedOfEntry.set(r.entryId, i + 1));
  orderB.forEach((r, i) => seedOfEntry.set(r.entryId, direct + i + 1));
  const entryOfSeed = new Map<number, number>();
  seedOfEntry.forEach((seed, entryId) => entryOfSeed.set(seed, entryId));
  const userOfEntry = new Map(entries.map((e) => [e.id, e.userId]));

  const matchTotal = plan.rounds.reduce((t, r) => t + r.matches.length, 0);
  let bracket = existing;
  if (!bracket) {
    const roundIdBase = await reserveIds(ctx, "quizRounds", plan.rounds.length);
    const matchIdBase = await reserveIds(ctx, "quizMatches", matchTotal);
    bracket = { competitionId: comp.id, status: "building", rngSeed, roundIdBase, matchIdBase, participantCount: entries.length };
    // this document is what stops a second bracket: it can only be created once
    await ctx.fs.set(`${C.quizBrackets}/${comp.id}`, { ...bracket, openingSize: plan.openingSize, openingRoundKey: plan.openingRoundKey, preliminaryMatches: plan.preliminaryMatches, byes: plan.byes, directQualifiers: plan.directQualifiers, seeded: comp.seeded, generatedBy: actorId, generatedAt: new Date() }, { mustNotExist: true });
  }
  const now = new Date();
  const ops: WriteOp[] = [];
  ranked.forEach((r) => {
    const seed = seedOfEntry.get(r.entryId) as number;
    ops.push({ type: "set", path: `${C.quizRankings}/${comp.id}_${r.entryId}`, data: { competitionId: comp.id, entryId: r.entryId, userId: userOfEntry.get(r.entryId) as number, rank: r.rank, seed, score: r.score, timeMs: r.timeMs, played: r.played, tieNote: r.tieNote, qualification: plan.qualification[seed - 1] } });
  });
  draws.forEach((d, i) => ops.push({ type: "set", path: `${C.quizDraws}/${comp.id}_rank_${i}`, data: { id: i + 1, competitionId: comp.id, context: "ranking_tie", subject: d.subject, entryIds: d.entryIds, result: d.order, rngSeed: `${rngSeed}:rank`, createdAt: now } }));

  const roundIds: number[] = [];
  for (const r of plan.rounds) {
    const preferred = poolStageFor(r.entrants, r.preliminary);
    const pool = (await pickPool(ctx, comp.id, preferred)) ?? preferred;
    const id = bracket.roundIdBase + r.index;
    roundIds.push(id);
    ops.push({ type: "set", path: `${C.quizRounds}/${id}`, data: { id, competitionId: comp.id, key: r.key, label: r.label, position: r.index + 1, entrants: r.entrants, poolStage: pool, status: "pending", openedAt: null, closedAt: null } });
  }

  // matches: every ID is known first, so each match can point at the one its winner moves into
  const idOf = new Map<string, number>();
  let n = 0;
  for (const r of plan.rounds) for (const m of r.matches) idOf.set(`${r.index}:${m.matchNo}`, bracket.matchIdBase + n++);
  const label = (src: SlotSource): string => (src.kind === "seed" ? `Seed ${src.seed}` : src.kind === "bye" ? "Bye" : `Winner of ${plan.rounds[src.round].label} match ${src.matchNo}`);
  const entryFor = (src: SlotSource): number | null => (src.kind === "seed" ? (entryOfSeed.get(src.seed) as number) : null);
  const docs = new Map<number, Match>();
  for (const r of plan.rounds) {
    for (const m of r.matches) {
      const a = entryFor(m.a), b = entryFor(m.b);
      const id = idOf.get(`${r.index}:${m.matchNo}`) as number;
      docs.set(id, { id, competitionId: comp.id, roundId: roundIds[r.index], matchNo: m.matchNo, isBye: m.isBye, status: m.isBye ? "closed" : "waiting", aEntryId: a, bEntryId: b, aSource: label(m.a), bSource: label(m.b),
        aSubmittedAt: null, bSubmittedAt: null, aScore: null, bScore: null, aTimeMs: null, bTimeMs: null, winnerEntryId: m.isBye ? (a ?? b) : null, decidedBy: m.isBye ? "bye" : null, nextMatchId: null, nextSlot: null });
    }
  }
  for (const r of plan.rounds) for (const m of r.matches) {
    const here = idOf.get(`${r.index}:${m.matchNo}`) as number;
    for (const [slot, src] of [["a", m.a], ["b", m.b]] as const) if (src.kind === "winner") { const f = docs.get(idOf.get(`${src.round}:${src.matchNo}`) as number)!; f.nextMatchId = here; f.nextSlot = slot; }
  }
  for (const d of docs.values()) if (d.isBye && d.nextMatchId && d.winnerEntryId) { const next = docs.get(d.nextMatchId)!; if (d.nextSlot === "a") next.aEntryId = d.winnerEntryId; else next.bEntryId = d.winnerEntryId; }
  for (const d of docs.values()) if (!d.isBye && d.aEntryId && d.bEntryId) d.status = "ready";
  for (const d of docs.values()) ops.push({ type: "set", path: `${C.quizMatches}/${d.id}`, data: { ...d, closedAt: d.isBye ? now : null, aStartedAt: null, bStartedAt: null } });
  await writeAll(ctx, ops);
  // last: the bracket becomes live and the competition moves to the knockout stage, together
  await ctx.fs.commit([
    { type: "update", path: `${C.quizBrackets}/${comp.id}`, data: { status: "active" } },
    { type: "update", path: compPath(comp.id), data: { stage: "knockout", roundOpen: false } },
    auditWrite({ actorId, action: "quiz_bracket_generated", targetType: "quiz", targetId: comp.id, detail: `${entries.length} participants, bracket of ${plan.openingSize}` }),
  ]);

  const count = entries.length;
  const openingLabel = plan.rounds[plan.preliminaryMatches > 0 ? 1 : 0].label;
  const notices: Notice[] = ranked.map((r) => {
    const q = plan.qualification[(seedOfEntry.get(r.entryId) as number) - 1];
    const head = `${comp.title}: you ranked ${r.rank} of ${count} with ${r.score} point(s).`;
    const tail = q === "preliminary" ? " You play a preliminary match. Open the Quiz Arena to see your opponent." : q === "bye" ? ` You get a bye and go straight through the ${openingLabel}.` : ` You qualify directly for the ${openingLabel}.`;
    return { userId: userOfEntry.get(r.entryId) as number, title: "Your bracket is ready", body: head + tail };
  });
  const parts = [`${count} participants`, `bracket of ${plan.openingSize}`];
  if (plan.preliminaryMatches > 0) parts.push(`${plan.preliminaryMatches} preliminary match(es), ${plan.directQualifiers} direct qualifier(s)`);
  if (plan.byes > 0) parts.push(`${plan.byes} bye(s)`);
  return { notices, summary: parts.join(", ") };
}

async function openNextRound(ctx: Ctx, actor: Actor, comp: Comp): Promise<{ label: string; notices: Notice[] }> {
  const rounds = (await ctx.fs.query<Round>(C.quizRounds, { where: [["competitionId", "==", comp.id]], limit: 100 })).map((d) => d.data).sort((a, b) => a.position - b.position);
  if (rounds.some((r) => r.status === "open" || r.status === "closing")) throw new HttpError(400, "A round is already open.");
  const next = rounds.find((r) => r.status === "pending");
  if (!next) throw new HttpError(400, "There is no round waiting to be opened.");
  const pool = await pickPool(ctx, comp.id, poolStageFor(next.entrants, next.key === "preliminary"));
  if (!pool) throw new HttpError(400, "Add questions first: this round uses the quarter-final, semi-final or final questions (or the first round's questions if those are empty).");
  const playable = (await ctx.fs.query<Match>(C.quizMatches, { where: [["roundId", "==", next.id]], limit: 20000 })).map((d) => d.data).filter((m) => !m.isBye);
  if (playable.length === 0) throw new HttpError(400, "This round has no matches to play.");
  await ctx.fs.commit([
    { type: "update", path: `${C.quizRounds}/${next.id}`, data: { status: "open", openedAt: new Date(), poolStage: pool } },
    { type: "update", path: compPath(comp.id), data: { roundOpen: true } },
    auditWrite({ actorId: actor.id, action: "quiz_open_round", targetType: "quiz", targetId: comp.id, detail: next.label }),
  ]);
  const entryIds = new Set(playable.flatMap((m) => [m.aEntryId, m.bEntryId]).filter((x): x is number => x !== null));
  const users = (await entriesOf(ctx, comp.id)).filter((e) => entryIds.has(e.id));
  return { label: next.label, notices: users.map((u) => ({ userId: u.userId, title: `${next.label} is open`, body: `${comp.title}: your match is live. Open the Quiz Arena and play now.` })) };
}

const CLOSING_STALE_MS = 2 * 60_000;
// Decides every match of the open round, moves only the winners on, and (after the final) places everyone and pays the prizes.
async function closeOpenRound(ctx: Ctx, actor: Actor, comp: Comp): Promise<{ message: string; notices: Notice[] }> {
  const rounds = (await ctx.fs.query<Round>(C.quizRounds, { where: [["competitionId", "==", comp.id]], limit: 100 })).map((d) => d.data).sort((a, b) => a.position - b.position);
  const round = rounds.find((r) => r.status === "open" || r.status === "closing");
  if (!round) throw new HttpError(400, "No round is open.");
  // "closing" marks a close in progress; another close is only allowed once it has clearly stalled
  await ctx.fs.transaction(async (tx) => {
    const cur = (await tx.get<Round>(`${C.quizRounds}/${round.id}`))?.data;
    if (!cur || (cur.status !== "open" && cur.status !== "closing")) throw new HttpError(400, "No round is open.");
    if (cur.status === "closing" && cur.closingAt && Date.now() - new Date(cur.closingAt).getTime() < CLOSING_STALE_MS) throw new HttpError(409, "This round is already being closed. Wait a moment.");
    tx.write({ type: "update", path: `${C.quizRounds}/${round.id}`, data: { status: "closing", closingAt: new Date() } });
  });

  const limitMs = comp.secondsPerRound * 1000;
  const bracket = (await ctx.fs.get<Bracket>(`${C.quizBrackets}/${comp.id}`))!.data;
  const entries = await entriesOf(ctx, comp.id);
  const entryById = new Map(entries.map((e) => [e.id, e]));
  const isFinal = round.position === rounds[rounds.length - 1].position;
  const nextLabel = isFinal ? "" : rounds[round.position].label;
  const matches = (await ctx.fs.query<Match>(C.quizMatches, { where: [["roundId", "==", round.id]], limit: 20000 })).map((d) => d.data).filter((m) => m.status !== "closed").sort((a, b) => a.matchNo - b.matchNo);
  const notices: Notice[] = [];

  for (const part of chunk(matches, 80)) {
    const ops: WriteOp[] = [];
    for (const m of part) {
      if (m.aEntryId === null || m.bEntryId === null) throw new HttpError(500, `Match ${m.matchNo} in ${round.label} is missing a player.`);
      const side = (submitted: Date | null, score: number | null, time: number | null) => ({ submitted: submitted !== null, score: submitted !== null ? (score ?? 0) : 0, timeMs: submitted !== null ? (time ?? limitMs) : limitMs });
      const a = side(m.aSubmittedAt, m.aScore, m.aTimeMs), b = side(m.bSubmittedAt, m.bScore, m.bTimeMs);
      const seed = `${bracket.rngSeed}:m${m.id}`;
      const d = decideMatch(a, b, makeRng(seed));
      const winnerId = d.winner === "a" ? m.aEntryId : m.bEntryId;
      const loserId = d.winner === "a" ? m.bEntryId : m.aEntryId;
      ops.push({ type: "update", path: `${C.quizMatches}/${m.id}`, data: { status: "closed", closedAt: new Date(), winnerEntryId: winnerId, decidedBy: d.by, aScore: a.score, aTimeMs: a.submitted ? a.timeMs : null, bScore: b.score, bTimeMs: b.submitted ? b.timeMs : null } });
      if (d.by === "draw") ops.push({ type: "set", path: `${C.quizDraws}/${comp.id}_match_${m.id}`, data: { id: 1_000_000 + m.id, competitionId: comp.id, context: "match_tie", subject: `${round.label}, match ${m.matchNo}: tied on score and time`, entryIds: [m.aEntryId, m.bEntryId], result: [winnerId], rngSeed: seed, createdAt: new Date() } });
      const loser = entryById.get(loserId), winner = entryById.get(winnerId);
      if (loser) ops.push({ type: "update", path: entryPath(loser), data: { active: false } });
      if (m.nextMatchId) ops.push({ type: "update", path: `${C.quizMatches}/${m.nextMatchId}`, data: m.nextSlot === "a" ? { aEntryId: winnerId } : { bEntryId: winnerId } });
      if (!isFinal && winner && loser) {
        notices.push({ userId: winner.userId, title: "You're through!", body: `${comp.title}: you won your ${round.label} match and advance to the ${nextLabel}.` });
        notices.push({ userId: loser.userId, title: "Round over", body: `${comp.title}: you were knocked out in the ${round.label}. Thanks for playing!` });
      }
    }
    await ctx.fs.commit(ops);
  }
  // matches whose two players are now both known can be played
  if (!isFinal) {
    const upcoming = (await ctx.fs.query<Match>(C.quizMatches, { where: [["roundId", "==", rounds[round.position].id]], limit: 20000 })).filter((d) => d.data.status === "waiting" && d.data.aEntryId !== null && d.data.bEntryId !== null);
    for (const part of chunk(upcoming, 400)) await ctx.fs.commit(part.map((d) => ({ type: "update" as const, path: d.path, data: { status: "ready" } })));
  }
  await ctx.fs.commit([{ type: "update", path: `${C.quizRounds}/${round.id}`, data: { status: "closed", closedAt: new Date() } }, ...(isFinal ? [] : [{ type: "update" as const, path: compPath(comp.id), data: { roundOpen: false } }]), auditWrite({ actorId: actor.id, action: "quiz_close_round", targetType: "quiz", targetId: comp.id, detail: round.label })]);
  if (!isFinal) return { message: `${round.label} closed. ${matches.length} match(es) decided; the winners moved on to the ${nextLabel}.`, notices };

  // ----- the final is decided: place everyone and pay the prizes
  const all = (await ctx.fs.query<Match>(C.quizMatches, { where: [["competitionId", "==", comp.id]], limit: 20000 })).map((d) => d.data).filter((m) => !m.isBye);
  const rankings = (await ctx.fs.query<{ entryId: number; rank: number }>(C.quizRankings, { where: [["competitionId", "==", comp.id]], limit: 20000 })).map((d) => d.data);
  const roundIndex = new Map(rounds.map((r) => [r.id, r.position - 1]));
  const placings = rankings.map((r) => ({ entryId: r.entryId, exitRound: rounds.length, score: 0, timeMs: 0, rank: r.rank }));
  const byEntry = new Map(placings.map((p) => [p.entryId, p]));
  for (const m of all) {
    if (m.winnerEntryId === null || m.aEntryId === null || m.bEntryId === null) continue;
    const loserIsA = m.winnerEntryId === m.bEntryId;
    const p = byEntry.get(loserIsA ? m.aEntryId : m.bEntryId);
    if (p) { p.exitRound = roundIndex.get(m.roundId) ?? 0; p.score = (loserIsA ? m.aScore : m.bScore) ?? 0; p.timeMs = (loserIsA ? m.aTimeMs : m.bTimeMs) ?? limitMs; }
  }
  const order = orderPlacings(placings);
  const position = new Map(order.map((entryId, i) => [entryId, i + 1]));
  for (const part of chunk(order, 400)) await ctx.fs.commit(part.map((entryId) => ({ type: "update" as const, path: entryPath(entryById.get(entryId) as Entry), data: { finalPosition: position.get(entryId), active: false } })));

  const placed = order.slice(0, 10).map((entryId) => ({ entry: entryById.get(entryId) as Entry, pos: position.get(entryId) as number }));
  const pay = computeQuizPayouts(comp.totalCollectedKobo, placed.map((p) => p.pos), poolPercentFor(comp.sponsored));
  for (const p of placed) {
    const prize = pay.prizes[p.pos] ?? 0;
    if (prize <= 0) continue;
    try {
      await ctx.fs.transaction(async (tx) => {
        await applyLedger(tx, [{ userId: p.entry.userId, kind: "quiz_prize", amountKobo: prize, note: `Quiz prize (position ${p.pos}): ${comp.title}`.slice(0, 120), onceId: `quizprize_${comp.id}_${p.entry.id}` }]);
        tx.write({ type: "update", path: entryPath(p.entry), data: { prizeKobo: prize } });
      });
    } catch (e) {
      if (!(e instanceof DuplicateLedgerError)) throw e; // already paid by an earlier try
    }
    notices.push({ userId: p.entry.userId, title: "You won a prize!", body: `${comp.title}: you finished position ${p.pos} and won ₦${(prize / 100).toLocaleString("en-NG")}.` });
  }
  await ctx.fs.commit([
    { type: "update", path: compPath(comp.id), data: { stage: "completed", roundOpen: false, prizePoolKobo: pay.poolKobo, adminShareKobo: pay.adminKobo, completedAt: new Date() } },
    { type: "update", path: `${C.quizBrackets}/${comp.id}`, data: { status: "completed" } },
    auditWrite({ actorId: actor.id, action: "quiz_complete", targetType: "quiz", targetId: comp.id, detail: `pool ${pay.poolKobo}, admin ${pay.adminKobo}` }),
  ]);
  return { message: "The final is closed. Winners have been paid into their wallets.", notices };
}

// ---------------------------------------------------------------------------------------------------------------------------
// The admin's view of a competition (rankings / matches / draws), 50 per page.
// ---------------------------------------------------------------------------------------------------------------------------
const PAGE = 50;
export async function bracketView(ctx: Ctx, input: { competitionId: number; view: "rankings" | "matches" | "draws"; roundId?: number; page: number }) {
  const comp = await getComp(ctx, input.competitionId);
  const cid = input.competitionId;
  const [entries, attempts, bracketDoc, roundDocs, matchDocs] = await Promise.all([
    entriesOf(ctx, cid),
    ctx.fs.query<{ submittedAt: Date | null }>(C.quizAttempts, { where: [["competitionId", "==", cid], ["stage", "==", "state_round"]], limit: 20000 }),
    ctx.fs.get<Bracket & Record<string, any>>(`${C.quizBrackets}/${cid}`),
    ctx.fs.query<Round & { poolStage: string }>(C.quizRounds, { where: [["competitionId", "==", cid]], limit: 100 }),
    ctx.fs.query<Match>(C.quizMatches, { where: [["competitionId", "==", cid]], limit: 20000 }),
  ]);
  const rounds = roundDocs.map((d) => d.data).sort((a, b) => a.position - b.position);
  const matches = matchDocs.map((d) => d.data);
  const bracket = bracketDoc?.data ?? null;
  const entryById = new Map(entries.map((e) => [e.id, e]));
  const offset = (input.page - 1) * PAGE;
  const iso = (d: unknown) => new Date(d as Date).toISOString();
  let total = 0;
  let rankings: unknown[] = [], matchRows: unknown[] = [], draws: unknown[] = [];
  const nameFor = async (entryIds: number[]) => {
    const users = await getUsers(ctx, entryIds.map((i) => entryById.get(i)?.userId).filter((x): x is number => !!x));
    return (id: number) => { const e = entryById.get(id); return (e && users.get(e.userId)?.displayName) || `#${id}`; };
  };
  if (input.view === "rankings") {
    total = bracket ? bracket.participantCount : 0;
    const rows = (await ctx.fs.query<any>(C.quizRankings, { where: [["competitionId", "==", cid]], limit: 20000 })).map((d) => d.data).sort((a, b) => a.rank - b.rank).slice(offset, offset + PAGE);
    const name = await nameFor(rows.map((r) => r.entryId));
    rankings = rows.map((r) => ({ rank: r.rank, name: name(r.entryId), score: r.score, timeMs: r.timeMs, played: r.played, tieNote: r.tieNote, qualification: r.qualification, seed: r.seed, stillIn: entryById.get(r.entryId)?.active ?? false, finalPosition: entryById.get(r.entryId)?.finalPosition ?? null }));
  } else if (input.view === "matches") {
    const roundId = input.roundId ?? rounds.find((r) => r.status === "open")?.id ?? rounds.find((r) => r.status === "pending")?.id ?? rounds[rounds.length - 1]?.id;
    if (roundId) {
      const all = matches.filter((m) => m.roundId === roundId).sort((a, b) => a.matchNo - b.matchNo);
      total = all.length;
      const part = all.slice(offset, offset + PAGE);
      const name = await nameFor(part.flatMap((m) => [m.aEntryId, m.bEntryId, m.winnerEntryId]).filter((x): x is number => x !== null));
      matchRows = part.map((m) => ({ id: m.id, matchNo: m.matchNo, isBye: m.isBye, status: m.status,
        a: { name: m.aEntryId ? name(m.aEntryId) : null, source: m.aSource, score: m.aScore, timeMs: m.aTimeMs },
        b: { name: m.bEntryId ? name(m.bEntryId) : null, source: m.bSource, score: m.bScore, timeMs: m.bTimeMs },
        winner: m.winnerEntryId ? name(m.winnerEntryId) : null, decidedBy: m.decidedBy }));
    }
  } else {
    const all = (await ctx.fs.query<any>(C.quizDraws, { where: [["competitionId", "==", cid]], limit: 20000 })).map((d) => d.data).sort((a, b) => a.id - b.id);
    total = all.length;
    const part = all.slice(offset, offset + PAGE);
    const name = await nameFor(part.flatMap((d) => [...d.entryIds, ...d.result]));
    draws = part.map((d) => ({ id: d.id, context: d.context, subject: d.subject, names: d.entryIds.map(name), result: d.result.map(name), at: iso(d.createdAt) }));
  }
  return {
    competition: { id: comp.id, title: comp.title, stage: comp.stage, roundOpen: comp.roundOpen, format: comp.format, seeded: comp.seeded, secondsPerRound: comp.secondsPerRound,
      enrolmentClosed: comp.enrolmentClosedAt !== null, confirmedCount: comp.enrolmentCount ?? entries.length, qualifyingPlayed: attempts.filter((a) => a.data.submittedAt).length },
    bracket: bracket ? { participantCount: bracket.participantCount, openingSize: bracket.openingSize, openingRoundKey: bracket.openingRoundKey, preliminaryMatches: bracket.preliminaryMatches, byes: bracket.byes,
      directQualifiers: bracket.directQualifiers, seeded: bracket.seeded, status: bracket.status, generatedAt: iso(bracket.generatedAt) } : null,
    rounds: rounds.map((r) => { const ms = matches.filter((m) => m.roundId === r.id); return { id: r.id, key: r.key, label: r.label, position: r.position, entrants: r.entrants, status: r.status, poolStage: r.poolStage,
      matches: ms.length, decided: ms.filter((m) => m.status === "closed" && !m.isBye).length, byes: ms.filter((m) => m.isBye).length }; }),
    advancing: bracket ? entries.filter((e) => e.active).length : entries.length,
    view: input.view, page: input.page, pageSize: PAGE, total, rankings, matches: matchRows, draws,
  };
}
