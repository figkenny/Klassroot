import { db } from "../../helpers/db";
import { runEndpoint } from "../../helpers/runEndpoint";
import { dueReviews } from "../../helpers/study";
import { schema, type OutputType } from "./review_GET.schema";

// The signed-in learner's review questions that are due now (answers are NOT included), with their review progress.
export async function handle(request: Request) {
  return runEndpoint(request, { rule: "any", schema }, async (actor, input) => (await dueReviews(db, actor.id, input)) satisfies OutputType);
}