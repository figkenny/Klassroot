import { db } from "../../helpers/db";
import { runEndpoint } from "../../helpers/runEndpoint";
import { lessonAttemptDetail } from "../../helpers/study";
import { schema, type OutputType } from "./attempt_GET.schema";

// One finished attempt with the learner's answers. Only the learner who took it can open it.
export async function handle(request: Request) {
  return runEndpoint(request, { rule: "any", schema }, async (actor, input) => (await lessonAttemptDetail(db, actor.id, input.id)) satisfies OutputType);
}