import { sql } from "kysely";
import { db } from "./db";
import { HttpError } from "./HttpError";

// Backend only. Loads the student's enrollment with the course's exam settings and checks every lesson is done.
export async function loadExamContext(courseId: number, studentId: number) {
  const row = await db
    .selectFrom("courseEnrollments")
    .innerJoin("courses", "courses.id", "courseEnrollments.courseId")
    .select([
      "courseEnrollments.id as enrollmentId",
      "courseEnrollments.examPaid",
      "courseEnrollments.certificatePaid",
      "courses.title",
      "courses.creatorId",
      sql<string>`(select u.role::text from users u where u.id = courses.creator_id)`.as("creatorRole"),
      "courses.examFeeKobo",
      "courses.certificateFeeKobo",
      "courses.passMarkPercent",
      "courses.maxAttempts",
      "courses.examMinutes",
      sql<number>`(select count(*)::int from course_lessons l where l.course_id = courses.id)`.as("lessonsTotal"),
      sql<number>`(select count(*)::int from lesson_progress p where p.enrollment_id = course_enrollments.id)`.as("lessonsDone"),
    ])
    .where("courseEnrollments.courseId", "=", courseId)
    .where("courseEnrollments.studentId", "=", studentId)
    .executeTakeFirst();
  if (!row) throw new HttpError(403, "Enroll in this course first.");
  return { ...row, allLessonsDone: row.lessonsTotal > 0 && row.lessonsDone >= row.lessonsTotal };
}