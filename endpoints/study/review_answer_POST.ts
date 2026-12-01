import { db } from "../../helpers/db";
import { runEndpoint } from "../../helpers/runEndpoint";
import { answerReview } from "../../helpers/study";
import { schema, type OutputType } from "./review_answer_POST.schema";

// Answers one review question; the right answer and explanation are shown only after this answer is saved.
export async function handle(request: Request) {
  return runEndpoint(request, { rule: "any", schema }, async (actor, input) => (await answerReview(db, actor.id, input)) satisfies OutputType);
}