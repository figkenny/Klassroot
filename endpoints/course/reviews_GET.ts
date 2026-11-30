import { db } from "../../helpers/db";
import { HttpError } from "../../helpers/HttpError";
import { runEndpoint } from "../../helpers/runEndpoint";
import { listCourseReviews } from "../../helpers/study";
import { schema, type OutputType } from "./reviews_GET.schema";

// Reviews are written only by learners with a real enrolment, so everything listed here is from a verified enrolment.
export async function handle(request: Request) {
  return runEndpoint(request, { rule: "any", schema }, async (actor, input) => {
    const c = await db.selectFrom("courses").select(["id", "status", "creatorId"]).where("id", "=", input.courseId).executeTakeFirst();
    if (!c || (c.status === "pending" && c.creatorId !== actor.id && actor.role !== "admin")) throw new HttpError(404, "Course not found");
    const enrolled = await db.selectFrom("courseEnrollments").select("id").where("courseId", "=", c.id).where("studentId", "=", actor.id).executeTakeFirst();
    const list = await listCourseReviews(db, actor.id, c.id);
    return { ...list, canReview: !!enrolled, hasMine: list.items.some((i) => i.mine) } satisfies OutputType;
  });
}