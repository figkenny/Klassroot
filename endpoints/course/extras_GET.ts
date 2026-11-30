import { db } from "../../helpers/db";
import { getCourseExtras } from "../../helpers/courseExtras";
import { runEndpoint } from "../../helpers/runEndpoint";
import { schema, type OutputType } from "./extras_GET.schema";

// The course's outcomes, requirements and lesson quizzes (with answers) for its own tutor or an admin.
export async function handle(request: Request) {
  return runEndpoint(request, { rule: "any", schema }, async (actor, input) => (await getCourseExtras(db, actor, input.courseId)) satisfies OutputType);
}