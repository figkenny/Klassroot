import { db } from "../../helpers/db";
import { runEndpoint } from "../../helpers/runEndpoint";
import { startLessonQuiz } from "../../helpers/study";
import { schema, type OutputType } from "./quiz_start_POST.schema";

// Starts or resumes a lesson quiz for the signed-in learner (they must be enrolled and have finished the lesson).
export async function handle(request: Request) {
  return runEndpoint(request, { rule: "any", schema }, async (actor, input) => (await startLessonQuiz(db, actor.id, input)) satisfies OutputType);
}