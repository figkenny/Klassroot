import { randomBytes } from "crypto";
import type { Kysely } from "kysely";
import type { DB, QuizStage } from "./schema";
import { HttpError } from "./HttpError";
import { jsonValue } from "./jsonColumn";
import {
  decideMatch,
  makeRng,
  orderPlacings,
  planBracket,
  poolStageFor,
  rankEntries,
  shuffled,
  type RankInput,
  type SlotSource,
} from "./quizBracket";
import { computeQuizPayouts, poolPercentFor } from "./quizRules";

// Backend only. Everything that creates or changes a knockout bracket lives here, and every function runs inside the
// caller's database transaction. Rows are only ever INSERTED or moved forward (never deleted or regenerated), so
// refreshing a page, retrying a request or restarting the server can never reset a competition.
type Db = Kysely<DB>;
export type Notice = { userId: number; title: string; body: string };

const chunk = <T,>(items: T[], size = 400): T[][] => {
  const out: T[][] = [];
  for (let i = 0; i < items.length; i += size) out.push(items.slice(i, i + size));
  return out;
};

export async function saveNotices(trx: Db, notices: Notice[]): Promise<void> {
  for (const part of chunk(notices)) {
    await trx
      .insertInto("notifications")
      .values(part.map((n) => ({ userId: n.userId, type: "quiz", title: n.title.slice(0, 100), body: n.body.slice(0, 300), link: "/quiz" })))
      .execute();
  }
}

type Competition = {
  id: number;
  title: string;
  secondsPerRound: number;
  seeded: boolean;
  enrolmentClosedAt: Date | null;
  enrolmentCount: number | null;
  totalCollectedKobo: number;
  // sponsored quiz: totalCollectedKobo holds the sponsor's fund and 75% of it is the prize pool
  sponsored?: boolean;
};

// The competition's existing question set for a round, falling back to the qualifying-round set when that round has
// no questions of its own. Returns null when there is nothing to ask.
export async function pickPool(trx: Db, competitionId: number, preferred: QuizStage): Promise<QuizStage | null> {
  const rows = await trx.selectFrom("quizQuestions").select(["stage"]).where("competitionId", "=", competitionId).where("stage", "in", [preferred, "state_round"]).groupBy("stage").execute();
  const has = new Set(rows.map((r) => r.stage));
  if (has.has(preferred)) return preferred;
  if (has.has("state_round")) return "state_round";
  return null;
}

// ---------------------------------------------------------------------------------------------------------------
// 1. Enrolment closes: freeze the participant count.
// ---------------------------------------------------------------------------------------------------------------
export async function closeEnrolment(trx: Db, competitionId: number): Promise<number> {
  const entries = await trx.selectFrom("quizEntries").select("id").where("competitionId", "=", competitionId).execute();
  await trx
    .updateTable("quizCompetitions")
    .set({ stage: "enrolment_closed", enrolmentClosedAt: new Date(), enrolmentCount: entries.length, roundOpen: false })
    .where("id", "=", competitionId)
    .execute();
  return entries.length;
}

// ---------------------------------------------------------------------------------------------------------------
// 2. Qualifying round closed: rank everyone, then build the bracket (once, never again).
// ---------------------------------------------------------------------------------------------------------------
export async function generateBracket(trx: Db, comp: Competition, actorId: number): Promise<{ notices: Notice[]; summary: string }> {
  if (!comp.enrolmentClosedAt) throw new HttpError(400, "Close enrolment before building the bracket.");
  const already = await trx.selectFrom("quizBrackets").select("id").where("competitionId", "=", comp.id).executeTakeFirst();
  if (already) throw new HttpError(409, "The bracket has already been created and cannot be regenerated.");

  const entries = await trx.selectFrom("quizEntries").select(["id", "userId"]).where("competitionId", "=", comp.id).execute();
  if (entries.length < 2) throw new HttpError(400, "At least 2 confirmed participants are needed for a bracket. Cancel the competition to refund everyone.");
  if (comp.enrolmentCount !== null && comp.enrolmentCount !== entries.length) {
    throw new HttpError(500, "The number of participants changed after enrolment closed. Please contact support.");
  }

  const limitMs = comp.secondsPerRound * 1000;
  const attempts = await trx.selectFrom("quizAttempts").select(["userId", "score", "timeMs", "submittedAt"]).where("competitionId", "=", comp.id).where("stage", "=", "state_round").execute();
  const rows: RankInput[] = entries.map((e) => {
    const a = attempts.find((x) => x.userId === e.userId && x.submittedAt);
    return { entryId: e.id, score: a ? a.score : 0, timeMs: a ? (a.timeMs ?? limitMs) : null, played: !!a };
  });

  const rngSeed = `${comp.id}-${randomBytes(8).toString("hex")}`;
  const { ranked, draws } = rankEntries(rows, limitMs, makeRng(`${rngSeed}:rank`));
  const plan = planBracket(entries.length);
  if (!plan) throw new HttpError(400, "At least 2 confirmed participants are needed for a bracket.");

  // seeds: by rank when seeding is on; otherwise shuffled within the direct group and within the preliminary group
  const direct = plan.directQualifiers;
  const seedRng = makeRng(`${rngSeed}:seed`);
  const groupA = ranked.slice(0, direct);
  const groupB = ranked.slice(direct);
  const orderA = comp.seeded ? groupA : shuffled(groupA, seedRng);
  const orderB = comp.seeded ? groupB : shuffled(groupB, seedRng);
  const seedOfEntry = new Map<number, number>();
  orderA.forEach((r, i) => seedOfEntry.set(r.entryId, i + 1));
  orderB.forEach((r, i) => seedOfEntry.set(r.entryId, direct + i + 1));
  const entryOfSeed = new Map<number, number>();
  seedOfEntry.forEach((seed, entryId) => entryOfSeed.set(seed, entryId));
  const userOfEntry = new Map(entries.map((e) => [e.id, e.userId]));

  // rankings (the saved record of every qualification decision)
  for (const part of chunk(ranked)) {
    await trx
      .insertInto("quizRankings")
      .values(
        part.map((r) => {
          const seed = seedOfEntry.get(r.entryId) as number;
          return {
            competitionId: comp.id,
            entryId: r.entryId,
            userId: userOfEntry.get(r.entryId) as number,
            rank: r.rank,
            seed,
            score: r.score,
            timeMs: r.timeMs,
            played: r.played,
            tieNote: r.tieNote,
            qualification: plan.qualification[seed - 1],
          };
        })
      )
      .execute();
  }
  for (const d of draws) {
    await trx
      .insertInto("quizDraws")
      .values({ competitionId: comp.id, context: "ranking_tie", subject: d.subject, entryIds: jsonValue(d.entryIds), result: jsonValue(d.order), rngSeed: `${rngSeed}:rank` })
      .execute();
  }

  await trx
    .insertInto("quizBrackets")
    .values({
      competitionId: comp.id,
      participantCount: entries.length,
      openingSize: plan.openingSize,
      openingRoundKey: plan.openingRoundKey,
      preliminaryMatches: plan.preliminaryMatches,
      byes: plan.byes,
      directQualifiers: plan.directQualifiers,
      seeded: comp.seeded,
      rngSeed,
      generatedBy: actorId,
    })
    .execute();

  // rounds and matches
  const roundIds: number[] = [];
  for (const r of plan.rounds) {
    const preferred = poolStageFor(r.entrants, r.preliminary);
    const pool = (await pickPool(trx, comp.id, preferred)) ?? preferred;
    const row = await trx
      .insertInto("quizRounds")
      .values({ competitionId: comp.id, key: r.key, label: r.label, position: r.index + 1, entrants: r.entrants, poolStage: pool })
      .returning("id")
      .executeTakeFirstOrThrow();
    roundIds.push(row.id);
  }

  const label = (src: SlotSource): string =>
    src.kind === "seed" ? `Seed ${src.seed}` : src.kind === "bye" ? "Bye" : `Winner of ${plan.rounds[src.round].label} match ${src.matchNo}`;
  const entryFor = (src: SlotSource): number | null => (src.kind === "seed" ? (entryOfSeed.get(src.seed) as number) : null);
  const now = new Date();

  const matchId = new Map<string, number>();
  for (const r of plan.rounds) {
    const values = r.matches.map((m) => {
      const a = entryFor(m.a);
      const b = entryFor(m.b);
      const byeWinner = m.isBye ? (a ?? b) : null;
      return {
        competitionId: comp.id,
        roundId: roundIds[r.index],
        matchNo: m.matchNo,
        aEntryId: a,
        bEntryId: b,
        aSource: label(m.a),
        bSource: label(m.b),
        isBye: m.isBye,
        winnerEntryId: byeWinner,
        decidedBy: m.isBye ? ("bye" as const) : null,
        status: m.isBye ? "closed" : a && b ? "ready" : "waiting",
        closedAt: m.isBye ? now : null,
      };
    });
    for (const part of chunk(values)) {
      const inserted = await trx.insertInto("quizMatches").values(part).returning(["id", "matchNo"]).execute();
      for (const i of inserted) matchId.set(`${r.index}:${i.matchNo}`, i.id);
    }
  }

  // link every match to the one its winner moves into
  for (const r of plan.rounds) {
    for (const m of r.matches) {
      const here = matchId.get(`${r.index}:${m.matchNo}`) as number;
      for (const [slot, src] of [["a", m.a], ["b", m.b]] as const) {
        if (src.kind !== "winner") continue;
        const feeder = matchId.get(`${src.round}:${src.matchNo}`) as number;
        await trx.updateTable("quizMatches").set({ nextMatchId: here, nextSlot: slot }).where("id", "=", feeder).execute();
      }
    }
  }

  // byes: the player moves on immediately
  const byeMatches = await trx.selectFrom("quizMatches").select(["id", "winnerEntryId", "nextMatchId", "nextSlot"]).where("competitionId", "=", comp.id).where("isBye", "=", true).execute();
  for (const b of byeMatches) {
    if (!b.nextMatchId || !b.winnerEntryId) continue;
    await trx.updateTable("quizMatches").set(b.nextSlot === "a" ? { aEntryId: b.winnerEntryId } : { bEntryId: b.winnerEntryId }).where("id", "=", b.nextMatchId).execute();
  }
  await trx
    .updateTable("quizMatches")
    .set({ status: "ready" })
    .where("competitionId", "=", comp.id)
    .where("status", "=", "waiting")
    .where("isBye", "=", false)
    .where("aEntryId", "is not", null)
    .where("bEntryId", "is not", null)
    .execute();

  await trx.updateTable("quizCompetitions").set({ stage: "knockout", roundOpen: false }).where("id", "=", comp.id).execute();

  const n = entries.length;
  const openingLabel = plan.rounds[plan.preliminaryMatches > 0 ? 1 : 0].label;
  const notices: Notice[] = ranked.map((r) => {
    const q = plan.qualification[(seedOfEntry.get(r.entryId) as number) - 1];
    const head = `${comp.title}: you ranked ${r.rank} of ${n} with ${r.score} point(s).`;
    const tail =
      q === "preliminary"
        ? " You play a preliminary match. Open the Quiz Arena to see your opponent."
        : q === "bye"
          ? ` You get a bye and go straight through the ${openingLabel}.`
          : ` You qualify directly for the ${openingLabel}.`;
    return { userId: userOfEntry.get(r.entryId) as number, title: "Your bracket is ready", body: head + tail };
  });

  const parts = [`${n} participants`, `bracket of ${plan.openingSize}`];
  if (plan.preliminaryMatches > 0) parts.push(`${plan.preliminaryMatches} preliminary match(es), ${plan.directQualifiers} direct qualifier(s)`);
  if (plan.byes > 0) parts.push(`${plan.byes} bye(s)`);
  return { notices, summary: parts.join(", ") };
}

// ---------------------------------------------------------------------------------------------------------------
// 3. Open the next knockout round.
// ---------------------------------------------------------------------------------------------------------------
export async function openNextRound(trx: Db, comp: Competition): Promise<{ label: string; notices: Notice[] }> {
  const rounds = await trx.selectFrom("quizRounds").selectAll().where("competitionId", "=", comp.id).orderBy("position").execute();
  if (rounds.some((r) => r.status === "open")) throw new HttpError(400, "A round is already open.");
  const next = rounds.find((r) => r.status === "pending");
  if (!next) throw new HttpError(400, "There is no round waiting to be opened.");

  const preferred = poolStageFor(next.entrants, next.key === "preliminary");
  const pool = await pickPool(trx, comp.id, preferred);
  if (!pool) throw new HttpError(400, "Add questions first: this round uses the quarter-final, semi-final or final questions (or the first round's questions if those are empty).");

  const playable = await trx
    .selectFrom("quizMatches")
    .select(["id", "aEntryId", "bEntryId"])
    .where("roundId", "=", next.id)
    .where("isBye", "=", false)
    .execute();
  if (playable.length === 0) throw new HttpError(400, "This round has no matches to play.");

  await trx.updateTable("quizRounds").set({ status: "open", openedAt: new Date(), poolStage: pool }).where("id", "=", next.id).execute();
  await trx.updateTable("quizCompetitions").set({ roundOpen: true }).where("id", "=", comp.id).execute();

  const entryIds = playable.flatMap((m) => [m.aEntryId, m.bEntryId]).filter((x): x is number => x !== null);
  const users = entryIds.length ? await trx.selectFrom("quizEntries").select("userId").where("id", "in", entryIds).execute() : [];
  return {
    label: next.label,
    notices: users.map((u) => ({ userId: u.userId, title: `${next.label} is open`, body: `${comp.title}: your match is live. Open the Quiz Arena and play now.` })),
  };
}

// ---------------------------------------------------------------------------------------------------------------
// 4. Close the open round: decide every match, move only the winners on, and finish the competition after the final.
// ---------------------------------------------------------------------------------------------------------------
export async function closeOpenRound(trx: Db, comp: Competition): Promise<{ message: string; notices: Notice[] }> {
  const round = await trx.selectFrom("quizRounds").selectAll().where("competitionId", "=", comp.id).where("status", "=", "open").executeTakeFirst();
  if (!round) throw new HttpError(400, "No round is open.");
  const bracket = await trx.selectFrom("quizBrackets").selectAll().where("competitionId", "=", comp.id).executeTakeFirstOrThrow();
  const limitMs = comp.secondsPerRound * 1000;
  const matches = await trx.selectFrom("quizMatches").selectAll().where("roundId", "=", round.id).where("status", "<>", "closed").orderBy("matchNo").execute();
  const notices: Notice[] = [];
  const entryUser = async (ids: number[]) => {
    const rows = ids.length ? await trx.selectFrom("quizEntries").select(["id", "userId"]).where("id", "in", ids).execute() : [];
    return new Map(rows.map((r) => [r.id, r.userId]));
  };
  const involved = matches.flatMap((m) => [m.aEntryId, m.bEntryId]).filter((x): x is number => x !== null);
  const users = new Map<number, number>();
  for (const part of chunk(involved, 1000)) (await entryUser(part)).forEach((u, id) => users.set(id, u));

  const rounds = await trx.selectFrom("quizRounds").select(["id", "label", "position"]).where("competitionId", "=", comp.id).orderBy("position").execute();
  const isFinal = round.position === rounds[rounds.length - 1].position;
  const nextLabel = isFinal ? "" : rounds[round.position].label;

  for (const m of matches) {
    if (m.aEntryId === null || m.bEntryId === null) throw new HttpError(500, `Match ${m.matchNo} in ${round.label} is missing a player.`);
    const side = (submitted: Date | null, score: number | null, time: number | null) => ({
      submitted: submitted !== null,
      score: submitted !== null ? (score ?? 0) : 0,
      timeMs: submitted !== null ? (time ?? limitMs) : limitMs,
    });
    const a = side(m.aSubmittedAt, m.aScore, m.aTimeMs);
    const b = side(m.bSubmittedAt, m.bScore, m.bTimeMs);
    const seed = `${bracket.rngSeed}:m${m.id}`;
    const d = decideMatch(a, b, makeRng(seed));
    const winnerId = d.winner === "a" ? m.aEntryId : m.bEntryId;
    const loserId = d.winner === "a" ? m.bEntryId : m.aEntryId;

    await trx
      .updateTable("quizMatches")
      .set({
        status: "closed",
        closedAt: new Date(),
        winnerEntryId: winnerId,
        decidedBy: d.by,
        aScore: a.score,
        aTimeMs: a.submitted ? a.timeMs : null,
        bScore: b.score,
        bTimeMs: b.submitted ? b.timeMs : null,
      })
      .where("id", "=", m.id)
      .execute();
    if (d.by === "draw") {
      await trx
        .insertInto("quizDraws")
        .values({
          competitionId: comp.id,
          context: "match_tie",
          subject: `${round.label}, match ${m.matchNo}: tied on score and time`,
          entryIds: jsonValue([m.aEntryId, m.bEntryId]),
          result: jsonValue([winnerId]),
          rngSeed: seed,
        })
        .execute();
    }
    await trx.updateTable("quizEntries").set({ active: false }).where("id", "=", loserId).execute();

    if (m.nextMatchId) {
      await trx.updateTable("quizMatches").set(m.nextSlot === "a" ? { aEntryId: winnerId } : { bEntryId: winnerId }).where("id", "=", m.nextMatchId).execute();
      await trx
        .updateTable("quizMatches")
        .set({ status: "ready" })
        .where("id", "=", m.nextMatchId)
        .where("status", "=", "waiting")
        .where("aEntryId", "is not", null)
        .where("bEntryId", "is not", null)
        .execute();
    }
    if (!isFinal) {
      notices.push({ userId: users.get(winnerId) as number, title: "You're through!", body: `${comp.title}: you won your ${round.label} match and advance to the ${nextLabel}.` });
      notices.push({ userId: users.get(loserId) as number, title: "Round over", body: `${comp.title}: you were knocked out in the ${round.label}. Thanks for playing!` });
    }
  }

  await trx.updateTable("quizRounds").set({ status: "closed", closedAt: new Date() }).where("id", "=", round.id).execute();

  if (!isFinal) {
    await trx.updateTable("quizCompetitions").set({ roundOpen: false }).where("id", "=", comp.id).execute();
    return { message: `${round.label} closed. ${matches.length} match(es) decided; the winners moved on to the ${nextLabel}.`, notices };
  }

  // ----- the final is decided: place everyone and pay the prizes
  const all = await trx.selectFrom("quizMatches").selectAll().where("competitionId", "=", comp.id).where("isBye", "=", false).execute();
  const rankings = await trx.selectFrom("quizRankings").select(["entryId", "rank"]).where("competitionId", "=", comp.id).execute();
  const rankOf = new Map(rankings.map((r) => [r.entryId, r.rank]));
  const roundIndex = new Map(rounds.map((r) => [r.id, r.position - 1]));
  const placings = rankings.map((r) => ({ entryId: r.entryId, exitRound: rounds.length, score: 0, timeMs: 0, rank: r.rank }));
  const byEntry = new Map(placings.map((p) => [p.entryId, p]));
  for (const m of all) {
    if (m.winnerEntryId === null || m.aEntryId === null || m.bEntryId === null) continue;
    const loserIsA = m.winnerEntryId === m.bEntryId;
    const loserId = loserIsA ? m.aEntryId : m.bEntryId;
    const p = byEntry.get(loserId);
    if (p) {
      p.exitRound = roundIndex.get(m.roundId) ?? 0;
      p.score = (loserIsA ? m.aScore : m.bScore) ?? 0;
      p.timeMs = (loserIsA ? m.aTimeMs : m.bTimeMs) ?? limitMs;
    }
  }
  const order = orderPlacings(placings);
  for (const [i, entryId] of order.entries()) {
    await trx.updateTable("quizEntries").set({ finalPosition: i + 1, active: false }).where("id", "=", entryId).execute();
  }

  const placed = await trx.selectFrom("quizEntries").select(["id", "userId", "finalPosition"]).where("competitionId", "=", comp.id).where("finalPosition", "<=", 10).execute();
  const pay = computeQuizPayouts(comp.totalCollectedKobo, placed.map((p) => p.finalPosition ?? 0), poolPercentFor(comp.sponsored));
  for (const p of placed) {
    const prize = pay.prizes[p.finalPosition ?? 0] ?? 0;
    if (prize <= 0) continue;
    await trx.insertInto("ledgerEntries").values({ userId: p.userId, kind: "quiz_prize", amountKobo: prize, note: `Quiz prize (position ${p.finalPosition}): ${comp.title}`.slice(0, 120) }).execute();
    await trx.updateTable("quizEntries").set({ prizeKobo: prize }).where("id", "=", p.id).execute();
    notices.push({ userId: p.userId, title: "You won a prize!", body: `${comp.title}: you finished position ${p.finalPosition} and won ₦${(prize / 100).toLocaleString("en-NG")}.` });
  }
  await trx
    .updateTable("quizCompetitions")
    .set({ stage: "completed", roundOpen: false, prizePoolKobo: pay.poolKobo, adminShareKobo: pay.adminKobo, completedAt: new Date() })
    .where("id", "=", comp.id)
    .execute();
  await trx.updateTable("quizBrackets").set({ status: "completed" }).where("competitionId", "=", comp.id).execute();
  void rankOf;
  return { message: "The final is closed. Winners have been paid into their wallets.", notices };
}
