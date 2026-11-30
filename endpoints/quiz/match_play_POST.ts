import { db } from "../../helpers/db";
import { HttpError } from "../../helpers/HttpError";
import { jsonArray } from "../../helpers/jsonColumn";
import { runEndpoint } from "../../helpers/runEndpoint";
import { schema, type OutputType } from "./match_play_POST.schema";

// A head-to-head knockout match. Both players answer the same questions against the same clock; the server marks the
// answers and the correct ones never reach the phone. One timed attempt per player per match.
export async function handle(request: Request) {
  return runEndpoint(request, { rule: "any", schema }, async (actor, input) => {
    const comp = await db.selectFrom("quizCompetitions").selectAll().where("id", "=", input.competitionId).executeTakeFirst();
    if (!comp || comp.format !== "knockout" || comp.stage !== "knockout" || !comp.roundOpen) throw new HttpError(400, "No knockout round is open right now.");
    const entry = await db.selectFrom("quizEntries").select(["id", "active"]).where("competitionId", "=", comp.id).where("userId", "=", actor.id).executeTakeFirst();
    if (!entry) throw new HttpError(403, "You are not taking part in this competition.");
    const round = await db.selectFrom("quizRounds").selectAll().where("competitionId", "=", comp.id).where("status", "=", "open").executeTakeFirst();
    if (!round) throw new HttpError(400, "No knockout round is open right now.");
    const match = await db
      .selectFrom("quizMatches")
      .selectAll()
      .where("roundId", "=", round.id)
      .where("isBye", "=", false)
      .where((eb) => eb.or([eb("aEntryId", "=", entry.id), eb("bEntryId", "=", entry.id)]))
      .executeTakeFirst();
    if (!match || match.status === "closed") throw new HttpError(403, "You don't have a match in this round.");
    const side = match.aEntryId === entry.id ? "a" : "b";
    const submittedAt = side === "a" ? match.aSubmittedAt : match.bSubmittedAt;
    const limitMs = comp.secondsPerRound * 1000;
    const questions = () =>
      db.selectFrom("quizQuestions").select(["id", "question", "options", "correctIndex"]).where("competitionId", "=", comp.id).where("stage", "=", round.poolStage).orderBy("id").execute();

    if (input.action === "start") {
      if (submittedAt) throw new HttpError(400, "You have already played this match.");
      // start the clock exactly once, even if two requests arrive together
      await db
        .updateTable("quizMatches")
        .set(side === "a" ? { aStartedAt: new Date() } : { bStartedAt: new Date() })
        .where("id", "=", match.id)
        .where(side === "a" ? "aStartedAt" : "bStartedAt", "is", null)
        .execute();
      const fresh = await db.selectFrom("quizMatches").select(["aStartedAt", "bStartedAt"]).where("id", "=", match.id).executeTakeFirstOrThrow();
      const startedAt = side === "a" ? fresh.aStartedAt : fresh.bStartedAt;
      const left = limitMs - (Date.now() - new Date(startedAt as Date).getTime());
      if (left <= 0) throw new HttpError(400, "Your time for this match has ended.");
      const qs = await questions();
      return {
        questions: qs.map((q) => ({ id: q.id, question: q.question, options: jsonArray<string>(q.options) })),
        secondsLeft: Math.floor(left / 1000),
        roundLabel: round.label,
      } satisfies OutputType;
    }

    const startedAt = side === "a" ? match.aStartedAt : match.bStartedAt;
    if (!startedAt || submittedAt) throw new HttpError(400, "No active attempt to submit.");
    const elapsed = Date.now() - new Date(startedAt).getTime();
    const qs = await questions();
    const late = elapsed > limitMs + 15000;
    const score = late ? 0 : qs.filter((q) => input.answers.some((a) => a.questionId === q.id && a.choice === q.correctIndex)).length;
    const done = { submittedAt: new Date(), score, timeMs: Math.min(elapsed, limitMs) };
    await db
      .updateTable("quizMatches")
      .set(side === "a" ? { aSubmittedAt: done.submittedAt, aScore: done.score, aTimeMs: done.timeMs } : { bSubmittedAt: done.submittedAt, bScore: done.score, bTimeMs: done.timeMs })
      .where("id", "=", match.id)
      .where(side === "a" ? "aSubmittedAt" : "bSubmittedAt", "is", null)
      .execute();
    return { score, total: qs.length } satisfies OutputType;
  });
}