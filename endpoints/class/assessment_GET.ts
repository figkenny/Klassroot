import { db } from "../../helpers/db";
import { loadLockReasons } from "../../helpers/classProgress";
import { jsonValue } from "../../helpers/jsonColumn";
import { deadlineOf, isPastDeadline, loadAssessment, readAnswers } from "../../helpers/classAssessment";
import { lessonTitle, markAttempt, percentOf } from "../../helpers/classroomLessons";
import { publicName } from "../../helpers/publicName";
import { runEndpoint } from "../../helpers/runEndpoint";
import { schema, type ExamReviewItem, type OutputType } from "./assessment_GET.schema";

// The exam behind a post. Tutors get the questions with the correct answers (the marking guide) and every student's
// result. Students get the questions WITHOUT answers while the exam is running. Only after they hand in do they get
// their score, what they chose, the correct answer and the reason for it. The tutor's private note is never sent.
export async function handle(request: Request) {
  return runEndpoint(request, { rule: "any", schema }, async (actor, input) => {
    const { post, access, assessment, questions, mod } = await loadAssessment(input.postId, actor);
    const totalMarks = questions.reduce((s, q) => s + q.marks, 0);
    const base = {
      postId: post.id,
      title: lessonTitle(post.title, post.body),
      kind: post.kind,
      timeLimitMinutes: assessment.timeLimitMinutes,
      questionCount: questions.length,
      totalMarks,
    };

    if (mod) {
      const rows = await db
        .selectFrom("classroomAttempts")
        .innerJoin("users", "users.id", "classroomAttempts.studentId")
        .select([
          "classroomAttempts.id",
          "classroomAttempts.studentId",
          "classroomAttempts.submittedAt",
          "classroomAttempts.score",
          "classroomAttempts.total",
          "users.displayName",
          "users.role",
        ])
        .where("classroomAttempts.assessmentId", "=", assessment.id)
        .orderBy("classroomAttempts.id")
        .limit(500)
        .execute();
      return {
        ...base,
        role: "tutor",
        status: "not_started",
        secondsLeft: null,
        guide: questions.map((q) => ({
          id: q.id,
          position: q.position,
          question: q.question,
          options: q.options,
          correctIndex: q.correctIndex,
          marks: q.marks,
          note: q.note,
          explanation: q.explanation,
        })),
        attempts: rows.map((r) => ({
          attemptId: r.id,
          studentId: r.studentId,
          studentName: publicName({ role: r.role, displayName: r.displayName }, actor.role),
          status: r.submittedAt ? ("submitted" as const) : ("in_progress" as const),
          score: r.submittedAt ? r.score : null,
          total: r.submittedAt ? r.total : null,
          percent: r.submittedAt ? percentOf(r.score ?? 0, r.total ?? totalMarks) : null,
          submittedAt: r.submittedAt ? new Date(r.submittedAt).toISOString() : null,
        })),
      } satisfies OutputType;
    }

    let attempt = await db
      .selectFrom("classroomAttempts")
      .select(["id", "startedAt", "submittedAt", "score", "total", "answers"])
      .where("assessmentId", "=", assessment.id)
      .where("studentId", "=", actor.id)
      .executeTakeFirst();

    // The time ran out while the student was away: close it with no answers, so it can't be finished later.
    if (attempt && !attempt.submittedAt && isPastDeadline(attempt.startedAt, assessment.timeLimitMinutes)) {
      const closed = await db
        .updateTable("classroomAttempts")
        .set({ submittedAt: new Date(), score: 0, total: totalMarks, answers: jsonValue({}) })
        .where("id", "=", attempt.id)
        .where("submittedAt", "is", null)
        .returning(["id", "startedAt", "submittedAt", "score", "total", "answers"])
        .executeTakeFirst();
      attempt = closed ?? (await db.selectFrom("classroomAttempts").select(["id", "startedAt", "submittedAt", "score", "total", "answers"]).where("id", "=", attempt.id).executeTakeFirst());
    }

    if (!attempt) {
      const lockedReason = access.isEnrolled ? (await loadLockReasons(post.classroomId, actor.id, access.cls.subject)).get(post.id) : undefined;
      return { ...base, role: "student", status: "not_started", secondsLeft: null, lockedReason } satisfies OutputType;
    }

    if (!attempt.submittedAt) {
      const dl = deadlineOf(attempt.startedAt, assessment.timeLimitMinutes);
      return {
        ...base,
        role: "student",
        status: "in_progress",
        secondsLeft: dl ? Math.max(0, Math.round((dl.getTime() - Date.now()) / 1000)) : null,
        questions: questions.map((q) => ({ id: q.id, question: q.question, options: q.options, marks: q.marks })),
      } satisfies OutputType;
    }

    const marked = markAttempt(
      questions.map((q) => ({ id: q.id, correctIndex: q.correctIndex, marks: q.marks })),
      readAnswers(attempt.answers)
    );
    const items: ExamReviewItem[] = questions.map((q, i) => ({
      id: q.id,
      question: q.question,
      options: q.options,
      marks: q.marks,
      chosen: marked.items[i].chosen,
      correct: marked.items[i].correct,
      // safe to reveal: this branch only runs once this student has handed in
      correctIndex: q.correctIndex,
      explanation: q.explanation,
    }));
    return {
      ...base,
      role: "student",
      status: "submitted",
      secondsLeft: null,
      result: {
        score: attempt.score ?? marked.score,
        total: attempt.total ?? totalMarks,
        percent: percentOf(attempt.score ?? marked.score, attempt.total ?? totalMarks),
        submittedAt: new Date(attempt.submittedAt).toISOString(),
        items,
      },
    } satisfies OutputType;
  });
}
