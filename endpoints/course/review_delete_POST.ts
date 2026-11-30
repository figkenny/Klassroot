import { db } from "../../helpers/db";
import { runEndpoint } from "../../helpers/runEndpoint";
import { deleteCourseReview } from "../../helpers/study";
import { schema, type OutputType } from "./review_delete_POST.schema";

export async function handle(request: Request) {
  return runEndpoint(request, { rule: "any", schema }, async (actor, input) => {
    await deleteCourseReview(db, actor.id, input.courseId);
    return { ok: true } satisfies OutputType;
  });
}