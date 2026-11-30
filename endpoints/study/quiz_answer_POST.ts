import { db } from "../../helpers/db";
import { runEndpoint } from "../../helpers/runEndpoint";
import { answerLessonQuiz } from "../../helpers/study";
import { schema, type OutputType } from "./quiz_answer_POST.schema";

// Saves one answer, then reveals whether it was right with a short explanation.
export async function handle(request: Request) {
  return runEndpoint(request, { rule: "any", schema }, async (actor, input) => (await answerLessonQuiz(db, actor.id, input)) satisfies OutputType);
}