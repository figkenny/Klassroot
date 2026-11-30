import { sql } from "kysely";
import { db } from "../../helpers/db";
import { runEndpoint } from "../../helpers/runEndpoint";
import type { OutputType } from "./mine_GET.schema";

export async function handle(request: Request) {
  return runEndpoint(request, { rule: "any" }, async (actor) => {
    const [learning, teaching] = await Promise.all([
      db
        .selectFrom("courseEnrollments")
        .innerJoin("courses", "courses.id", "courseEnrollments.courseId")
        .select([
          "courses.id as courseId",
          "courses.title",
          "courses.category",
          "courses.certificateFeeKobo",
          "courseEnrollments.certificatePaid",
          sql<number>`(select count(*)::int from lesson_progress p where p.enrollment_id = course_enrollments.id)`.as("lessonsDone"),
          sql<number>`(select count(*)::int from course_lessons l where l.course_id = courses.id)`.as("lessonsTotal"),
          sql<boolean>`exists (select 1 from exam_attempts a where a.enrollment_id = course_enrollments.id and a.passed = true)`.as("passed"),
          sql<string | null>`(select c.code from certificates c where c.enrollment_id = course_enrollments.id)`.as("certificateCode"),
        ])
        .where("courseEnrollments.studentId", "=", actor.id)
        .orderBy("courseEnrollments.id", "desc")
        .limit(50)
        .execute(),
      db
        .selectFrom("courses")
        .select([
          "id",
          "title",
          "status",
          "adminNote",
          sql<number>`(select count(*)::int from course_enrollments e where e.course_id = courses.id)`.as("enrolled"),
          sql<number>`(select coalesce(sum(e.creator_kobo + e.exam_creator_kobo + e.cert_creator_kobo), 0)::int from course_enrollments e where e.course_id = courses.id)`.as("earnedKobo"),
        ])
        .where("creatorId", "=", actor.id)
        .orderBy("id", "desc")
        .limit(50)
        .execute(),
    ]);
    return {
      learning: learning.map((l) => ({
        courseId: l.courseId,
        title: l.title,
        category: l.category,
        lessonsDone: l.lessonsDone,
        lessonsTotal: l.lessonsTotal,
        passed: l.passed,
        certificateCode: l.certificateCode,
        certificateUnlocked: !!l.certificateCode && (l.certificatePaid || l.certificateFeeKobo === 0),
      })),
      teaching,
    } satisfies OutputType;
  });
}