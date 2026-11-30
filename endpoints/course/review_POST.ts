import { db } from "../../helpers/db";
import { runEndpoint } from "../../helpers/runEndpoint";
import { saveCourseReview } from "../../helpers/study";
import { schema, type OutputType } from "./review_POST.schema";

// Writes or edits the signed-in learner's review. It needs a real enrolment in the course, and there is only ever one
// review per enrolment (saving again edits it).
export async function handle(request: Request) {
  return runEndpoint(request, { rule: "any", schema }, async (actor, input) => {
    await saveCourseReview(db, actor.id, input);
    return { ok: true } satisfies OutputType;
  });
}