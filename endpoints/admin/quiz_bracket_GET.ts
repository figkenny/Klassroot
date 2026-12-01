import { sql } from "kysely";
import { db } from "../../helpers/db";
import { HttpError } from "../../helpers/HttpError";
import { jsonArray } from "../../helpers/jsonColumn";
import { runEndpoint } from "../../helpers/runEndpoint";
import { schema, type DrawRow, type MatchRow, type OutputType, type RankingRow } from "./quiz_bracket_GET.schema";

const PAGE = 50;

// The admin's whole view of a knockout competition: enrolment count, qualification rankings, bracket size,
// preliminary matches, byes, rounds, match results, draws and who is still in. Large lists are paged.
export async function handle(request: Request) {
  return runEndpoint(request, { rule: "admin", schema }, async (_actor, input) => {
    const comp = await db.selectFrom("quizCompetitions").selectAll().where("id", "=", input.competitionId).executeTakeFirst();
    if (!comp) throw new HttpError(404, "Competition not found.");

    const [liveCount, played, bracket, rounds, roundStats, alive] = await Promise.all([
      db.selectFrom("quizEntries").select(sql<number>`count(*)::int`.as("n")).where("competitionId", "=", comp.id).executeTakeFirstOrThrow(),
      db.selectFrom("quizAttempts").select(sql<number>`count(*)::int`.as("n")).where("competitionId", "=", comp.id).where("stage", "=", "state_round").where("submittedAt", "is not", null).executeTakeFirstOrThrow(),
      db.selectFrom("quizBrackets").selectAll().where("competitionId", "=", comp.id).executeTakeFirst(),
      db.selectFrom("quizRounds").selectAll().where("competitionId", "=", comp.id).orderBy("position").execute(),
      db
        .selectFrom("quizMatches")
        .select([
          "roundId",
          sql<number>`count(*)::int`.as("matches"),
          sql<number>`count(*) filter (where status = 'closed' and not is_bye)::int`.as("decided"),
          sql<number>`count(*) filter (where is_bye)::int`.as("byes"),
        ])
        .where("competitionId", "=", comp.id)
        .groupBy("roundId")
        .execute(),
      db.selectFrom("quizEntries").select(sql<number>`count(*)::int`.as("n")).where("competitionId", "=", comp.id).where("active", "=", true).executeTakeFirstOrThrow(),
    ]);

    let rankings: RankingRow[] = [];
    let matches: MatchRow[] = [];
    let draws: DrawRow[] = [];
    let total = 0;
    const offset = (input.page - 1) * PAGE;

    if (input.view === "rankings") {
      total = bracket ? bracket.participantCount : 0;
      const rows = await db
        .selectFrom("quizRankings as r")
        .innerJoin("users as u", "u.id", "r.userId")
        .innerJoin("quizEntries as e", "e.id", "r.entryId")
        .select(["r.rank", "u.displayName", "r.score", "r.timeMs", "r.played", "r.tieNote", "r.qualification", "r.seed", "e.active", "e.finalPosition"])
        .where("r.competitionId", "=", comp.id)
        .orderBy("r.rank")
        .limit(PAGE)
        .offset(offset)
        .execute();
      rankings = rows.map((r) => ({
        rank: r.rank,
        name: r.displayName,
        score: r.score,
        timeMs: r.timeMs,
        played: r.played,
        tieNote: r.tieNote,
        qualification: r.qualification as RankingRow["qualification"],
        seed: r.seed,
        stillIn: r.active,
        finalPosition: r.finalPosition,
      }));
    } else if (input.view === "matches") {
      const roundId = input.roundId ?? rounds.find((r) => r.status === "open")?.id ?? rounds.find((r) => r.status === "pending")?.id ?? rounds[rounds.length - 1]?.id;
      if (roundId) {
        const t = await db.selectFrom("quizMatches").select(sql<number>`count(*)::int`.as("n")).where("roundId", "=", roundId).executeTakeFirstOrThrow();
        total = t.n;
        const ms = await db.selectFrom("quizMatches").selectAll().where("roundId", "=", roundId).orderBy("matchNo").limit(PAGE).offset(offset).execute();
        const ids = Array.from(new Set(ms.flatMap((m) => [m.aEntryId, m.bEntryId, m.winnerEntryId]).filter((x): x is number => x !== null)));
        const names = ids.length
          ? await db.selectFrom("quizEntries").innerJoin("users", "users.id", "quizEntries.userId").select(["quizEntries.id", "users.displayName"]).where("quizEntries.id", "in", ids).execute()
          : [];
        const nameOf = new Map(names.map((n) => [n.id, n.displayName]));
        matches = ms.map((m) => ({
          id: m.id,
          matchNo: m.matchNo,
          isBye: m.isBye,
          status: m.status,
          a: { name: m.aEntryId ? (nameOf.get(m.aEntryId) ?? null) : null, source: m.aSource, score: m.aScore, timeMs: m.aTimeMs },
          b: { name: m.bEntryId ? (nameOf.get(m.bEntryId) ?? null) : null, source: m.bSource, score: m.bScore, timeMs: m.bTimeMs },
          winner: m.winnerEntryId ? (nameOf.get(m.winnerEntryId) ?? null) : null,
          decidedBy: m.decidedBy,
        }));
      }
    } else {
      const t = await db.selectFrom("quizDraws").select(sql<number>`count(*)::int`.as("n")).where("competitionId", "=", comp.id).executeTakeFirstOrThrow();
      total = t.n;
      const ds = await db.selectFrom("quizDraws").selectAll().where("competitionId", "=", comp.id).orderBy("id").limit(PAGE).offset(offset).execute();
      const ids = Array.from(new Set(ds.flatMap((d) => [...jsonArray<number>(d.entryIds), ...jsonArray<number>(d.result)])));
      const names = ids.length
        ? await db.selectFrom("quizEntries").innerJoin("users", "users.id", "quizEntries.userId").select(["quizEntries.id", "users.displayName"]).where("quizEntries.id", "in", ids).execute()
        : [];
      const nameOf = new Map(names.map((n) => [n.id, n.displayName]));
      const nm = (id: number) => nameOf.get(id) ?? `#${id}`;
      draws = ds.map((d) => ({
        id: d.id,
        context: d.context,
        subject: d.subject,
        names: jsonArray<number>(d.entryIds).map(nm),
        result: jsonArray<number>(d.result).map(nm),
        at: new Date(d.createdAt).toISOString(),
      }));
    }

    const stat = new Map(roundStats.map((s) => [s.roundId, s]));
    return {
      competition: {
        id: comp.id,
        title: comp.title,
        stage: comp.stage,
        roundOpen: comp.roundOpen,
        format: comp.format,
        seeded: comp.seeded,
        secondsPerRound: comp.secondsPerRound,
        enrolmentClosed: comp.enrolmentClosedAt !== null,
        confirmedCount: comp.enrolmentCount ?? liveCount.n,
        qualifyingPlayed: played.n,
      },
      bracket: bracket
        ? {
            participantCount: bracket.participantCount,
            openingSize: bracket.openingSize,
            openingRoundKey: bracket.openingRoundKey,
            preliminaryMatches: bracket.preliminaryMatches,
            byes: bracket.byes,
            directQualifiers: bracket.directQualifiers,
            seeded: bracket.seeded,
            status: bracket.status,
            generatedAt: new Date(bracket.generatedAt).toISOString(),
          }
        : null,
      rounds: rounds.map((r) => ({
        id: r.id,
        key: r.key,
        label: r.label,
        position: r.position,
        entrants: r.entrants,
        status: r.status,
        poolStage: r.poolStage,
        matches: stat.get(r.id)?.matches ?? 0,
        decided: stat.get(r.id)?.decided ?? 0,
        byes: stat.get(r.id)?.byes ?? 0,
      })),
      advancing: bracket ? alive.n : liveCount.n,
      view: input.view,
      page: input.page,
      pageSize: PAGE,
      total,
      rankings,
      matches,
      draws,
    } satisfies OutputType;
  });
}