import { db } from "../../helpers/db";
import { HttpError } from "../../helpers/HttpError";
import { runEndpoint } from "../../helpers/runEndpoint";
import { schema, type OutputType } from "./lesson_complete_POST.schema";

export async function handle(request: Request) {
  return runEndpoint(request, { rule: "any", schema }, async (actor, input) => {
    const enrollment = await db
      .selectFrom("courseEnrollments")
      .select("id")
      .where("courseId", "=", input.courseId)
      .where("studentId", "=", actor.id)
      .executeTakeFirst();
    if (!enrollment) throw new HttpError(403, "Enroll in this course first.");
    const lesson = await db
      .selectFrom("courseLessons")
      .select("id")
      .where("id", "=", input.lessonId)
      .where("courseId", "=", input.courseId)
      .executeTakeFirst();
    if (!lesson) throw new HttpError(404, "Lesson not found");
    await db
      .insertInto("lessonProgress")
      .values({ enrollmentId: enrollment.id, lessonId: lesson.id })
      .onConflict((oc) => oc.columns(["enrollmentId", "lessonId"]).doNothing())
      .execute();
    return { ok: true } satisfies OutputType;
  });
}