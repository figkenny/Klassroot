import { db } from "../../helpers/db";
import { newCertificateCode } from "../../helpers/certificateCode";
import { gradeExam } from "../../helpers/courseRules";
import { HttpError } from "../../helpers/HttpError";
import { jsonArray } from "../../helpers/jsonColumn";
import { notify } from "../../helpers/notify";
import { runEndpoint } from "../../helpers/runEndpoint";
import { completeTutorTraining, getTrainingCourseId } from "../../helpers/tutorOnboarding";
import { schema, type OutputType } from "./exam_submit_POST.schema";

const GRACE_MS = 60_000;

// Grades on the server from the stored correct answers. A late submission fails.
export async function handle(request: Request) {
  return runEndpoint(request, { rule: "any", schema }, async (actor, input) => {
    const attempt = await db
      .selectFrom("examAttempts")
      .innerJoin("courseEnrollments", "courseEnrollments.id", "examAttempts.enrollmentId")
      .innerJoin("courses", "courses.id", "courseEnrollments.courseId")
      .select([
        "examAttempts.id",
        "examAttempts.questionIds",
        "examAttempts.startedAt",
        "examAttempts.submittedAt",
        "courseEnrollments.id as enrollmentId",
        "courseEnrollments.studentId",
        "courses.id as courseId",
        "courses.title",
        "courses.passMarkPercent",
        "courses.maxAttempts",
        "courses.examMinutes",
      ])
      .where("examAttempts.id", "=", input.attemptId)
      .executeTakeFirst();
    if (!attempt || attempt.studentId !== actor.id) throw new HttpError(404, "Exam attempt not found");
    if (attempt.submittedAt) throw new HttpError(409, "This attempt was already submitted.");

    const timedOut = Date.now() > new Date(attempt.startedAt).getTime() + attempt.examMinutes * 60_000 + GRACE_MS;
    const questionIds = jsonArray<number>(attempt.questionIds);
    const qs = questionIds.length
      ? await db.selectFrom("courseQuestions").select(["id", "correctIndex"]).where("id", "in", questionIds).execute()
      : [];
    const graded = timedOut
      ? { scorePercent: 0, passed: false }
      : gradeExam(qs, input.answers, attempt.passMarkPercent);

    let certificateCode: string | null = null;
    await db.transaction().execute(async (trx) => {
      const fresh = await trx
        .selectFrom("examAttempts")
        .select("submittedAt")
        .where("id", "=", attempt.id)
        .forUpdate()
        .executeTakeFirstOrThrow();
      if (fresh.submittedAt) throw new HttpError(409, "This attempt was already submitted.");
      await trx
        .updateTable("examAttempts")
        .set({ submittedAt: new Date(), scorePercent: graded.scorePercent, passed: graded.passed })
        .where("id", "=", attempt.id)
        .execute();
      if (graded.passed) {
        const existing = await trx.selectFrom("certificates").select("code").where("enrollmentId", "=", attempt.enrollmentId).executeTakeFirst();
        if (existing) {
          certificateCode = existing.code;
        } else {
          for (let i = 0; i < 5 && !certificateCode; i++) {
            const code = newCertificateCode();
            const ins = await trx
              .insertInto("certificates")
              .values({
                code,
                enrollmentId: attempt.enrollmentId,
                courseId: attempt.courseId,
                studentId: actor.id,
                studentName: actor.displayName,
                courseTitle: attempt.title,
                scorePercent: graded.scorePercent,
              })
              .onConflict((oc) => oc.doNothing())
              .returning("code")
              .executeTakeFirst();
            if (ins) certificateCode = ins.code;
          }
        }
      }
    });

    // Passing the free Desktop Publishing course is part of becoming a tutor: record it and issue the appointment letter.
    if (graded.passed && certificateCode) {
      try {
        if ((await getTrainingCourseId()) === attempt.courseId) await completeTutorTraining(actor.id);
      } catch (e) {
        console.error("tutor training completion failed (the Teach screen will retry)", e);
      }
    }

    const used = await db
      .selectFrom("examAttempts")
      .select((eb) => eb.fn.countAll<string>().as("n"))
      .where("enrollmentId", "=", attempt.enrollmentId)
      .executeTakeFirstOrThrow();

    await notify(actor.id, {
      type: "exam_result",
      title: graded.passed ? "You passed the exam" : "Exam result",
      body: graded.passed
        ? `Congratulations! You scored ${graded.scorePercent}% in "${attempt.title}". Your certificate is ready.`
        : `You scored ${graded.scorePercent}% in "${attempt.title}". The pass mark is ${attempt.passMarkPercent}%.`,
      link: "/dashboard",
    });

    return {
      scorePercent: graded.scorePercent,
      passed: graded.passed,
      passMark: attempt.passMarkPercent,
      timedOut,
      certificateCode,
      attemptsLeft: Math.max(0, attempt.maxAttempts - Number(used.n)),
    } satisfies OutputType;
  });
}