import { sql } from "kysely";
import { db } from "../../helpers/db";
import { computeQuizPayouts, poolPercentFor } from "../../helpers/quizRules";
import { runEndpoint } from "../../helpers/runEndpoint";
import type { OutputType } from "./list_GET.schema";

export async function handle(request: Request) {
  return runEndpoint(request, { rule: "any" }, async (actor) => {
    const comps = await db.selectFrom("quizCompetitions").selectAll().orderBy("id", "desc").limit(30).execute();
    const ids = comps.map((c) => c.id);
    if (ids.length === 0) return { competitions: [] } satisfies OutputType;
    const [counts, mine, attempts, qs, top] = await Promise.all([
      db.selectFrom("quizEntries").select(["competitionId", sql<number>`count(*)::int`.as("n")]).where("competitionId", "in", ids).groupBy("competitionId").execute(),
      db.selectFrom("quizEntries").selectAll().where("competitionId", "in", ids).where("userId", "=", actor.id).execute(),
      db.selectFrom("quizAttempts").select(["competitionId", "stage"]).where("competitionId", "in", ids).where("userId", "=", actor.id).where("submittedAt", "is not", null).execute(),
      db.selectFrom("quizQuestions").select(["competitionId", "stage", sql<number>`count(*)::int`.as("n")]).where("competitionId", "in", ids).groupBy(["competitionId", "stage"]).execute(),
      db
        .selectFrom("quizEntries")
        .innerJoin("users", "users.id", "quizEntries.userId")
        .select(["quizEntries.competitionId", "quizEntries.groupNo", "quizEntries.finalPosition", "quizEntries.prizeKobo", "users.displayName"])
        .where("quizEntries.competitionId", "in", ids)
        .where("quizEntries.finalPosition", "<=", 10)
        .orderBy("quizEntries.finalPosition")
        .execute(),
    ]);
    const competitions = comps.map((c) => {
      const me = mine.find((m) => m.competitionId === c.id);
      const pay = computeQuizPayouts(c.totalCollectedKobo, Array.from({ length: 10 }, (_, i) => i + 1), poolPercentFor(c.sponsored));
      return {
        id: c.id,
        title: c.title,
        description: c.description,
        entryFeeKobo: c.entryFeeKobo,
        sponsored: c.sponsored,
        sponsorName: c.sponsored ? c.sponsorName : null,
        sponsorLogoUrl: c.sponsored ? c.sponsorLogoUrl : null,
        stage: c.stage,
        roundOpen: c.roundOpen,
        format: c.format,
        seeded: c.seeded,
        enrolmentClosed: c.enrolmentClosedAt !== null,
        confirmedCount: c.enrolmentCount,
        secondsPerRound: c.secondsPerRound,
        groupSize: c.groupSize,
        advancePerState: c.advancePerState,
        quarterAdvance: c.quarterAdvance,
        semiAdvance: c.semiAdvance,
        entryCount: counts.find((x) => x.competitionId === c.id)?.n ?? 0,
        totalCollectedKobo: c.totalCollectedKobo,
        poolKobo: pay.poolKobo,
        firstKobo: pay.prizes[1] ?? 0,
        secondKobo: pay.prizes[2] ?? 0,
        thirdKobo: pay.prizes[3] ?? 0,
        questionCounts: Object.fromEntries(qs.filter((q) => q.competitionId === c.id).map((q) => [q.stage, q.n])),
        mine: me
          ? { groupNo: me.groupNo, active: me.active, finalPosition: me.finalPosition, prizeKobo: me.prizeKobo, played: attempts.filter((a) => a.competitionId === c.id).map((a) => a.stage) }
          : null,
        winners: c.stage === "completed"
          ? top.filter((t) => t.competitionId === c.id).map((t) => ({ position: t.finalPosition ?? 0, name: t.displayName, state: t.groupNo ? `Group ${t.groupNo}` : "", prizeKobo: t.prizeKobo }))
          : [],
      };
    });
    return { competitions } satisfies OutputType;
  });
}