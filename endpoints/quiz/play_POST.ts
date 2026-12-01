import { db } from "../../helpers/db";
import { HttpError } from "../../helpers/HttpError";
import { PLAY_STAGES } from "../../helpers/quizRules";
import { runEndpoint } from "../../helpers/runEndpoint";
import { schema, type OutputType } from "./play_POST.schema";

// One timed attempt per student per round. Answers are marked on the server; correct answers never reach the phone.
export async function handle(request: Request) {
  return runEndpoint(request, { rule: "any", schema }, async (actor, input) => {
    const comp = await db.selectFrom("quizCompetitions").selectAll().where("id", "=", input.competitionId).executeTakeFirst();
    if (!comp || !comp.roundOpen || !(PLAY_STAGES as readonly string[]).includes(comp.stage)) throw new HttpError(400, "This round is not open right now.");
    const entry = await db.selectFrom("quizEntries").select("active").where("competitionId", "=", comp.id).where("userId", "=", actor.id).executeTakeFirst();
    if (!entry?.active) throw new HttpError(403, "You are not taking part in this round.");
    const limitMs = comp.secondsPerRound * 1000;
    const findAttempt = () =>
      db.selectFrom("quizAttempts").selectAll().where("competitionId", "=", comp.id).where("userId", "=", actor.id).where("stage", "=", comp.stage).executeTakeFirst();

    if (input.action === "start") {
      let attempt = await findAttempt();
      if (!attempt) {
        await db.insertInto("quizAttempts").values({ competitionId: comp.id, userId: actor.id, stage: comp.stage }).onConflict((oc) => oc.doNothing()).execute();
        attempt = await findAttempt();
      }
      if (!attempt || attempt.submittedAt) throw new HttpError(400, "You have already played this round.");
      const left = limitMs - (Date.now() - new Date(attempt.startedAt).getTime());
      if (left <= 0) throw new HttpError(400, "Your time for this round has ended.");
      const qs = await db.selectFrom("quizQuestions").select(["id", "question", "options"]).where("competitionId", "=", comp.id).where("stage", "=", comp.stage).orderBy("id").execute();
      return { questions: qs.map((q) => ({ id: q.id, question: q.question, options: q.options as string[] })), secondsLeft: Math.floor(left / 1000) } satisfies OutputType;
    }

    const attempt = await findAttempt();
    if (!attempt || attempt.submittedAt) throw new HttpError(400, "No active attempt to submit.");
    const elapsed = Date.now() - new Date(attempt.startedAt).getTime();
    const qs = await db.selectFrom("quizQuestions").select(["id", "correctIndex"]).where("competitionId", "=", comp.id).where("stage", "=", comp.stage).execute();
    const late = elapsed > limitMs + 15000;
    const score = late ? 0 : qs.filter((q) => input.answers.some((a) => a.questionId === q.id && a.choice === q.correctIndex)).length;
    await db.updateTable("quizAttempts").set({ submittedAt: new Date(), score, timeMs: Math.min(elapsed, limitMs) }).where("id", "=", attempt.id).where("submittedAt", "is", null).execute();
    return { score, total: qs.length } satisfies OutputType;
  });
}