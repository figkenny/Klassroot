import { sql } from "kysely";
import { db } from "../../helpers/db";
import { HttpError } from "../../helpers/HttpError";
import { runEndpoint } from "../../helpers/runEndpoint";
import { publisherAvatar, publisherName } from "../../helpers/publicName";
import { COURSE_REFUND_DAYS } from "../../helpers/classroomRules";
import { ratingSummary } from "../../helpers/study";
import { signedPrivateUrl } from "../../helpers/tutorAccess";
import { schema, type OutputType } from "./get_GET.schema";

// Lesson text and video links are only sent to enrolled students, the creator and admins.
export async function handle(request: Request) {
  return runEndpoint(request, { rule: "any", schema }, async (actor, input) => {
    const c = await db
      .selectFrom("courses")
      .innerJoin("users", "users.id", "courses.creatorId")
      .select([
        "courses.id",
        "courses.title",
        "courses.description",
        "courses.category",
        "courses.priceKobo",
        "courses.examFeeKobo",
        "courses.certificateFeeKobo",
        "courses.passMarkPercent",
        "courses.maxAttempts",
        "courses.examMinutes",
        "courses.status",
        "courses.adminNote",
        "courses.creatorId",
        "users.displayName as creatorName",
        "users.avatarUrl as creatorAvatarUrl",
        "users.role as creatorRole",
        sql<number>`(select count(*)::int from course_enrollments e where e.course_id = courses.id)`.as("enrolledCount"),
        sql<number>`(select count(*)::int from course_questions q where q.course_id = courses.id)`.as("questionCount"),
      ])
      .where("courses.id", "=", input.id)
      .executeTakeFirst();
    const isAdmin = actor.role === "admin";
    const isMine = !!c && c.creatorId === actor.id;
    if (!c) throw new HttpError(404, "Course not found");

    const enrollment = await db
      .selectFrom("courseEnrollments")
      .select(["id", "examPaid", "certificatePaid"])
      .where("courseId", "=", c.id)
      .where("studentId", "=", actor.id)
      .executeTakeFirst();
    const access = !!enrollment || isMine || isAdmin;
    // unpublished or removed courses are visible only to their creator, admins and students who already paid
    if (c.status !== "published" && !access) throw new HttpError(404, "Course not found");

    const lessons = await db
      .selectFrom("courseLessons")
      .select(["id", "position", "title", "content", "videoUrl", "videoKey"])
      .where("courseId", "=", c.id)
      .orderBy("position")
      .execute();
    const done = enrollment
      ? new Set(
          (
            await db.selectFrom("lessonProgress").select("lessonId").where("enrollmentId", "=", enrollment.id).execute()
          ).map((r) => r.lessonId)
        )
      : new Set<number>();

    const playUrls = await Promise.all(lessons.map((l) => (access && l.videoKey ? signedPrivateUrl(l.videoKey) : Promise.resolve(null))));

    const [quizCounts, outcomes, rating, tutorProfile, tutorApp] = await Promise.all([
      db.selectFrom("lessonQuizQuestions").select(["lessonId", sql<number>`count(*)::int`.as("n")]).where("courseId", "=", c.id).where("active", "=", true).groupBy("lessonId").execute(),
      db.selectFrom("courseOutcomes").select("text").where("courseId", "=", c.id).orderBy("position").execute(),
      ratingSummary(db, [c.id]),
      db.selectFrom("tutorProfiles").select(["headline", "sampleKind"]).where("userId", "=", c.creatorId).executeTakeFirst(),
      db.selectFrom("tutorApplications").select("headline").where("userId", "=", c.creatorId).where("status", "=", "approved").executeTakeFirst(),
    ]);
    const quizN = new Map(quizCounts.map((q) => [q.lessonId, q.n]));
    const extra = await db.selectFrom("courses").select(["estimatedMinutes", "requirements"]).where("id", "=", c.id).executeTakeFirstOrThrow();

    let exam: OutputType["exam"] = null;
    if (enrollment) {
      const [attempts, cert] = await Promise.all([
        db
          .selectFrom("examAttempts")
          .select(["passed", "scorePercent"])
          .where("enrollmentId", "=", enrollment.id)
          .execute(),
        db.selectFrom("certificates").select("code").where("enrollmentId", "=", enrollment.id).executeTakeFirst(),
      ]);
      const scores = attempts.map((a) => a.scorePercent).filter((n): n is number => n !== null);
      exam = {
        examPaid: enrollment.examPaid || c.examFeeKobo === 0,
        attemptsUsed: attempts.length,
        allLessonsDone: lessons.length > 0 && lessons.every((l) => done.has(l.id)),
        passed: attempts.some((a) => a.passed === true),
        bestScore: scores.length ? Math.max(...scores) : null,
        certificateCode: cert?.code ?? null,
        certificateUnlocked: !!cert && (enrollment.certificatePaid || c.certificateFeeKobo === 0),
      };
    }

    return {
      id: c.id,
      title: c.title,
      description: c.description,
      category: c.category,
      priceKobo: c.priceKobo,
      examFeeKobo: c.examFeeKobo,
      certificateFeeKobo: c.certificateFeeKobo,
      passMarkPercent: c.passMarkPercent,
      maxAttempts: c.maxAttempts,
      examMinutes: c.examMinutes,
      status: c.status,
      adminNote: isMine || isAdmin ? c.adminNote : null,
      questionCount: c.questionCount,
      lessonCount: lessons.length,
      creatorId: c.creatorId,
      creatorName: publisherName(c.creatorRole, c.creatorName),
      creatorAvatarUrl: publisherAvatar(c.creatorRole, c.creatorAvatarUrl),
      byKlassroot: c.creatorRole === "admin",
      enrolledCount: c.enrolledCount,
      isEnrolled: !!enrollment,
      isMine,
      access,
      lessons: lessons.map((l, i) => ({
        id: l.id,
        position: l.position,
        title: l.title,
        content: access ? l.content : null,
        videoUrl: access ? l.videoUrl : null,
        videoPlayUrl: playUrls[i],
        completed: done.has(l.id),
        quizQuestions: quizN.get(l.id) ?? 0,
      })),
      exam,
      estimatedMinutes: extra.estimatedMinutes,
      requirements: extra.requirements,
      outcomes: outcomes.map((o) => o.text),
      rating: rating.get(c.id) ?? null,
      tutorHeadline: c.creatorRole === "admin" ? null : tutorProfile?.headline || tutorApp?.headline || null,
      hasSample: !!tutorProfile?.sampleKind,
      refundDays: COURSE_REFUND_DAYS,
    } satisfies OutputType;
  });
}