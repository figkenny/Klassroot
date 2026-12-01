import { db } from "../../helpers/db";
import { runEndpoint } from "../../helpers/runEndpoint";
import { courseProgress } from "../../helpers/study";
import { schema, type OutputType } from "./progress_GET.schema";

export async function handle(request: Request) {
  return runEndpoint(request, { rule: "any", schema }, async (actor, input) => (await courseProgress(db, actor.id, input.courseId)) satisfies OutputType);
}