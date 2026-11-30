import { db } from "../../helpers/db";
import { runEndpoint } from "../../helpers/runEndpoint";
import { schema, type OutputType } from "./quiz_questions_GET.schema";

// Admin only: every question with its right answer. A round's questions lock once students have played it.
export async function handle(request: Request) {
  return runEndpoint(request, { rule: "admin", schema }, async (_actor, input) => {
    const qs = await db.selectFrom("quizQuestions").selectAll().where("competitionId", "=", input.competitionId).orderBy("id").execute();
    const used = await db.selectFrom("quizAttempts").select("stage").where("competitionId", "=", input.competitionId).groupBy("stage").execute();
    const lockedStages = new Set<string>(used.map((u) => u.stage));
    return {
      questions: qs.map((q) => ({ id: q.id, stage: q.stage, question: q.question, options: q.options as string[], correctIndex: q.correctIndex, locked: lockedStages.has(q.stage) })),
    } satisfies OutputType;
  });
}