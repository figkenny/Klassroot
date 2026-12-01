import { sql, type Kysely } from "kysely";
import type { DB } from "./schema";
import { HttpError } from "./HttpError";
import { jsonArray } from "./jsonColumn";
import { markAttempts, outcomeProgress, scheduleAfterMiss, scheduleAfterReview } from "./studyRules";

// Backend only. Learning records: lesson quizzes, spaced review, progress and course reviews.
// Every function takes the signed-in person's id and only ever touches rows that belong to THEIR enrolment, so one
// learner can never read or change another learner's records. (The endpoints are thin wrappers around these.)
type Db = Kysely<DB>;

export async function ownEnrollment(db: Db, userId: number, courseId: number) {
  const e = await db
    .selectFrom("courseEnrollments")
    .select(["id", "courseId", "studentId"])
    .where("courseId", "=", courseId)
    .where("studentId", "=", userId)
    .executeTakeFirst();
  if (!e) throw new HttpError(403, "Enroll in this course first.");
  return e;
}

// ---------------------------------------------------------------------------------------------------------------
// Lesson quizzes
// ---------------------------------------------------------------------------------------------------------------
export type QuizQuestionOut = { id: number; question: string; options: string[] };

// Starts (or resumes) a quiz for a lesson the learner has finished. Never includes answers or explanations.
export async function startLessonQuiz(db: Db, userId: number, input: { courseId: number; lessonId: number }) {
  const enr = await ownEnrollment(db, userId, input.courseId);
  const lesson = await db.selectFrom("courseLessons").select("id").where("id", "=", input.lessonId).where("courseId", "=", input.courseId).executeTakeFirst();
  if (!lesson) throw new HttpError(404, "Lesson not found");
  const done = await db.selectFrom("lessonProgress").select("lessonId").where("enrollmentId", "=", enr.id).where("lessonId", "=", lesson.id).executeTakeFirst();
  if (!done) throw new HttpError(400, "Finish the lesson first, then take its quiz.");

  const questions = await db
    .selectFrom("lessonQuizQuestions")
    .select(["id", "question", "options", "position"])
    .where("lessonId", "=", lesson.id)
    .where("active", "=", true)
    .orderBy("position")
    .execute();
  if (questions.length === 0) throw new HttpError(400, "This lesson has no quiz.");

  let attempt = await db
    .selectFrom("lessonQuizAttempts")
    .select(["id", "total"])
    .where("enrollmentId", "=", enr.id)
    .where("lessonId", "=", lesson.id)
    .where("submittedAt", "is", null)
    .orderBy("id", "desc")
    .executeTakeFirst();
  if (!attempt) {
    attempt = await db
      .insertInto("lessonQuizAttempts")
      .values({ enrollmentId: enr.id, lessonId: lesson.id, total: questions.length })
      .returning(["id", "total"])
      .executeTakeFirstOrThrow();
  } else if (attempt.total !== questions.length) {
    await db.updateTable("lessonQuizAttempts").set({ total: questions.length }).where("id", "=", attempt.id).execute();
    attempt = { id: attempt.id, total: questions.length };
  }
  const answered = await db.selectFrom("lessonQuizAnswers").select("questionId").where("attemptId", "=", attempt.id).execute();
  const answeredIds = new Set(answered.map((a) => a.questionId));
  return {
    attemptId: attempt.id,
    total: questions.length,
    answered: answeredIds.size,
    questions: questions.filter((q) => !answeredIds.has(q.id)).map((q): QuizQuestionOut => ({ id: q.id, question: q.question, options: jsonArray<string>(q.options) })),
  };
}

// Saves ONE answer and only then tells the learner whether it was right. A wrong answer is also scheduled for review.
export async function answerLessonQuiz(db: Db, userId: number, input: { attemptId: number; questionId: number; choice: number }, now = new Date()) {
  const attempt = await db
    .selectFrom("lessonQuizAttempts as a")
    .innerJoin("courseEnrollments as e", "e.id", "a.enrollmentId")
    .select(["a.id", "a.lessonId", "a.submittedAt", "a.total", "a.enrollmentId", "e.studentId"])
    .where("a.id", "=", input.attemptId)
    .executeTakeFirst();
  if (!attempt || attempt.studentId !== userId) throw new HttpError(404, "Quiz attempt not found");
  if (attempt.submittedAt) throw new HttpError(409, "This quiz attempt is already finished.");

  const q = await db
    .selectFrom("lessonQuizQuestions")
    .selectAll()
    .where("id", "=", input.questionId)
    .where("lessonId", "=", attempt.lessonId)
    .where("active", "=", true)
    .executeTakeFirst();
  if (!q) throw new HttpError(404, "Question not found");
  const options = jsonArray<string>(q.options);
  if (!Number.isInteger(input.choice) || input.choice < 0 || input.choice >= options.length) throw new HttpError(400, "Choose one of the options.");
  const correct = input.choice === q.correctIndex;

  const inserted = await db
    .insertInto("lessonQuizAnswers")
    .values({
      attemptId: attempt.id,
      questionId: q.id,
      questionText: q.question,
      chosenText: options[input.choice],
      correctText: options[q.correctIndex] ?? "",
      choice: input.choice,
      correct,
      explanation: q.explanation,
    })
    .onConflict((oc) => oc.columns(["attemptId", "questionId"]).doNothing())
    .returning("id")
    .executeTakeFirst();
  if (!inserted) throw new HttpError(409, "You already answered this question.");

  if (!correct) {
    const s = scheduleAfterMiss(now);
    await db
      .insertInto("reviewCards")
      .values({ enrollmentId: attempt.enrollmentId, questionId: q.id, box: s.box, dueAt: s.dueAt })
      .onConflict((oc) => oc.columns(["enrollmentId", "questionId"]).doUpdateSet({ box: s.box, dueAt: s.dueAt, masteredAt: null }))
      .execute();
  }

  const totals = await db
    .selectFrom("lessonQuizAnswers")
    .select([sql<number>`count(*)::int`.as("n"), sql<number>`count(*) filter (where correct)::int`.as("ok")])
    .where("attemptId", "=", attempt.id)
    .executeTakeFirstOrThrow();
  const finished = totals.n >= attempt.total;
  if (finished) {
    await db.updateTable("lessonQuizAttempts").set({ submittedAt: now, score: totals.ok }).where("id", "=", attempt.id).where("submittedAt", "is", null).execute();
  }
  return {
    correct,
    // the right answer is only revealed after a WRONG answer (a learner who got it right already knows it)
    correctIndex: correct ? null : q.correctIndex,
    correctText: correct ? null : (options[q.correctIndex] ?? null),
    explanation: q.explanation,
    finished,
    score: finished ? totals.ok : null,
    total: attempt.total,
    answered: totals.n,
  };
}

export async function listLessonAttempts(db: Db, userId: number, input: { courseId: number; lessonId: number }) {
  const enr = await ownEnrollment(db, userId, input.courseId);
  const rows = await db
    .selectFrom("lessonQuizAttempts")
    .select(["id", "score", "total", "startedAt", "submittedAt"])
    .where("enrollmentId", "=", enr.id)
    .where("lessonId", "=", input.lessonId)
    .orderBy("id", "desc")
    .limit(50)
    .execute();
  return markAttempts(
    rows.map((r) => ({
      id: r.id,
      score: r.score,
      total: r.total,
      startedAt: new Date(r.startedAt).toISOString(),
      submittedAt: r.submittedAt ? new Date(r.submittedAt).toISOString() : null,
    }))
  );
}

export async function lessonAttemptDetail(db: Db, userId: number, attemptId: number) {
  const a = await db
    .selectFrom("lessonQuizAttempts as a")
    .innerJoin("courseEnrollments as e", "e.id", "a.enrollmentId")
    .select(["a.id", "a.score", "a.total", "a.submittedAt", "e.studentId"])
    .where("a.id", "=", attemptId)
    .executeTakeFirst();
  if (!a || a.studentId !== userId) throw new HttpError(404, "Quiz attempt not found");
  const answers = await db
    .selectFrom("lessonQuizAnswers")
    .select(["id", "questionText", "chosenText", "correctText", "correct", "explanation"])
    .where("attemptId", "=", a.id)
    .orderBy("id")
    .execute();
  return { id: a.id, score: a.score, total: a.total, finished: a.submittedAt !== null, answers };
}

// ---------------------------------------------------------------------------------------------------------------
// Spaced review
// ---------------------------------------------------------------------------------------------------------------
export async function dueReviews(db: Db, userId: number, input: { courseId?: number }, now = new Date()) {
  const own = () => {
    let q = db
      .selectFrom("reviewCards as c")
      .innerJoin("courseEnrollments as e", "e.id", "c.enrollmentId")
      .innerJoin("lessonQuizQuestions as q", "q.id", "c.questionId")
      .where("e.studentId", "=", userId)
      .where("q.active", "=", true);
    if (input.courseId) q = q.where("e.courseId", "=", input.courseId);
    return q;
  };
  const stats = await own()
    .select([
      sql<number>`count(*) filter (where c.mastered_at is null and c.due_at <= ${now})::int`.as("due"),
      sql<number>`count(*) filter (where c.mastered_at is null and c.due_at > ${now})::int`.as("upcoming"),
      sql<number>`count(*) filter (where c.mastered_at is not null)::int`.as("mastered"),
      sql<number>`count(*)::int`.as("total"),
      sql<Date | null>`min(c.due_at) filter (where c.mastered_at is null and c.due_at > ${now})`.as("nextDue"),
    ])
    .executeTakeFirstOrThrow();
  const rows = await own()
    .innerJoin("courseLessons as l", "l.id", "q.lessonId")
    .innerJoin("courses as co", "co.id", "e.courseId")
    .select(["c.id as cardId", "q.question", "q.options", "c.box", "l.title as lessonTitle", "co.title as courseTitle", "co.id as courseId"])
    .where("c.masteredAt", "is", null)
    .where("c.dueAt", "<=", now)
    .orderBy("c.dueAt")
    .limit(20)
    .execute();
  return {
    stats: { due: stats.due, upcoming: stats.upcoming, mastered: stats.mastered, total: stats.total, nextDueAt: stats.nextDue ? new Date(stats.nextDue).toISOString() : null },
    cards: rows.map((r) => ({ cardId: r.cardId, question: r.question, options: jsonArray<string>(r.options), box: r.box, lessonTitle: r.lessonTitle, courseTitle: r.courseTitle, courseId: r.courseId })),
  };
}

export async function answerReview(db: Db, userId: number, input: { cardId: number; choice: number }, now = new Date()) {
  const card = await db
    .selectFrom("reviewCards as c")
    .innerJoin("courseEnrollments as e", "e.id", "c.enrollmentId")
    .innerJoin("lessonQuizQuestions as q", "q.id", "c.questionId")
    .select(["c.id", "c.box", "c.dueAt", "c.masteredAt", "e.studentId", "q.options", "q.correctIndex", "q.explanation", "q.active"])
    .where("c.id", "=", input.cardId)
    .executeTakeFirst();
  if (!card || card.studentId !== userId || !card.active) throw new HttpError(404, "Review question not found");
  if (card.masteredAt) throw new HttpError(409, "You already mastered this question.");
  if (new Date(card.dueAt).getTime() > now.getTime()) throw new HttpError(400, "This question isn't due yet.");
  const options = jsonArray<string>(card.options);
  if (!Number.isInteger(input.choice) || input.choice < 0 || input.choice >= options.length) throw new HttpError(400, "Choose one of the options.");
  const correct = input.choice === card.correctIndex;
  const s = scheduleAfterReview(card.box, correct, now);
  await db
    .updateTable("reviewCards")
    .set({
      box: s.box,
      dueAt: s.dueAt,
      masteredAt: s.mastered ? now : null,
      lastAnsweredAt: now,
      timesSeen: sql`times_seen + 1`,
      timesCorrect: correct ? sql`times_correct + 1` : sql`times_correct`,
    })
    .where("id", "=", card.id)
    .execute();
  return {
    correct,
    correctIndex: card.correctIndex,
    correctText: options[card.correctIndex] ?? "",
    explanation: card.explanation,
    mastered: s.mastered,
    nextDueAt: s.mastered ? null : s.dueAt.toISOString(),
  };
}

// ---------------------------------------------------------------------------------------------------------------
// Progress
// ---------------------------------------------------------------------------------------------------------------
export async function courseProgress(db: Db, userId: number, courseId: number) {
  const enr = await ownEnrollment(db, userId, courseId);
  const lessons = await db.selectFrom("courseLessons").select(["id", "title", "position"]).where("courseId", "=", courseId).orderBy("position").execute();
  const [done, qcounts, attempts, outcomes, links, due, exam, cert] = await Promise.all([
    db.selectFrom("lessonProgress").select("lessonId").where("enrollmentId", "=", enr.id).execute(),
    db.selectFrom("lessonQuizQuestions").select(["lessonId", sql<number>`count(*)::int`.as("n")]).where("courseId", "=", courseId).where("active", "=", true).groupBy("lessonId").execute(),
    db.selectFrom("lessonQuizAttempts").select(["id", "lessonId", "score", "total", "submittedAt"]).where("enrollmentId", "=", enr.id).where("submittedAt", "is not", null).execute(),
    db.selectFrom("courseOutcomes").select(["id", "text", "position"]).where("courseId", "=", courseId).orderBy("position").execute(),
    db
      .selectFrom("lessonOutcomes as lo")
      .innerJoin("courseOutcomes as o", "o.id", "lo.outcomeId")
      .select(["lo.lessonId", "lo.outcomeId"])
      .where("o.courseId", "=", courseId)
      .execute(),
    dueReviews(db, userId, { courseId }),
    db.selectFrom("examAttempts").select(["passed", "scorePercent"]).where("enrollmentId", "=", enr.id).execute(),
    db.selectFrom("certificates").select("code").where("enrollmentId", "=", enr.id).executeTakeFirst(),
  ]);
  const completed = new Set(done.map((d) => d.lessonId));
  const qn = new Map(qcounts.map((q) => [q.lessonId, q.n]));

  const perLesson = lessons.map((l) => {
    const marked = markAttempts(attempts.filter((a) => a.lessonId === l.id).map((a) => ({ id: a.id, score: a.score, total: a.total, submittedAt: a.submittedAt })));
    const latest = marked.find((m) => m.isLatest);
    const best = marked.find((m) => m.isBest);
    return {
      lessonId: l.id,
      title: l.title,
      completed: completed.has(l.id),
      quizQuestions: qn.get(l.id) ?? 0,
      attempts: marked.length,
      latest: latest ? { score: latest.score, total: latest.total } : null,
      best: best ? { score: best.score, total: best.total } : null,
    };
  });
  const quizBest = new Map<number, number>();
  for (const p of perLesson) if (p.quizQuestions > 0) quizBest.set(p.lessonId, p.best ? p.best.score / p.best.total : 0);

  const outcomeRows = outcomes.map((o) => {
    const linked = links.filter((x) => x.outcomeId === o.id).map((x) => x.lessonId);
    return { id: o.id, text: o.text, ...outcomeProgress(linked, completed, quizBest) };
  });
  const scores = exam.map((e) => e.scorePercent).filter((s): s is number => s !== null);
  return {
    lessonsDone: perLesson.filter((p) => p.completed).length,
    lessonsTotal: lessons.length,
    lessons: perLesson,
    review: due.stats,
    outcomes: outcomeRows,
    exam: { attempts: exam.length, passed: exam.some((e) => e.passed === true), bestScore: scores.length ? Math.max(...scores) : null, certificateCode: cert?.code ?? null },
  };
}

// A short summary of every course the learner is enrolled in (for the "My learning" and "Progress" views)
export async function learningOverview(db: Db, userId: number) {
  const rows = await db
    .selectFrom("courseEnrollments as e")
    .innerJoin("courses as c", "c.id", "e.courseId")
    .select([
      "c.id as courseId",
      "c.title",
      sql<number>`(select count(*)::int from course_lessons l where l.course_id = c.id)`.as("lessonsTotal"),
      sql<number>`(select count(*)::int from lesson_progress p where p.enrollment_id = e.id)`.as("lessonsDone"),
      sql<number>`(select count(*)::int from lesson_quiz_attempts a where a.enrollment_id = e.id and a.submitted_at is not null)`.as("quizAttempts"),
      sql<boolean>`exists (select 1 from exam_attempts x where x.enrollment_id = e.id and x.passed = true)`.as("examPassed"),
    ])
    .where("e.studentId", "=", userId)
    .orderBy("e.id", "desc")
    .limit(50)
    .execute();
  const due = await dueReviews(db, userId, {});
  return { courses: rows, review: due.stats };
}

// ---------------------------------------------------------------------------------------------------------------
// Course reviews: only learners with a real enrolment, one per enrolment
// ---------------------------------------------------------------------------------------------------------------
export async function saveCourseReview(db: Db, userId: number, input: { courseId: number; rating: number; comment: string }) {
  const enr = await ownEnrollment(db, userId, input.courseId);
  if (!Number.isInteger(input.rating) || input.rating < 1 || input.rating > 5) throw new HttpError(400, "Choose a rating from 1 to 5.");
  const now = new Date();
  await db
    .insertInto("courseReviews")
    .values({ enrollmentId: enr.id, courseId: input.courseId, studentId: userId, rating: input.rating, comment: input.comment })
    .onConflict((oc) => oc.column("enrollmentId").doUpdateSet({ rating: input.rating, comment: input.comment, updatedAt: now }))
    .execute();
}

export async function deleteCourseReview(db: Db, userId: number, courseId: number) {
  const enr = await ownEnrollment(db, userId, courseId);
  await db.deleteFrom("courseReviews").where("enrollmentId", "=", enr.id).where("studentId", "=", userId).execute();
}

export async function ratingSummary(db: Db, courseIds: number[]) {
  if (courseIds.length === 0) return new Map<number, { avg: number; count: number }>();
  const rows = await db
    .selectFrom("courseReviews")
    .select(["courseId", sql<number>`avg(rating)::float`.as("avg"), sql<number>`count(*)::int`.as("n")])
    .where("courseId", "in", courseIds)
    .groupBy("courseId")
    .execute();
  return new Map(rows.map((r) => [r.courseId, { avg: Math.round(r.avg * 10) / 10, count: r.n }]));
}

export async function listCourseReviews(db: Db, viewerId: number, courseId: number) {
  const rows = await db
    .selectFrom("courseReviews as r")
    .innerJoin("users as u", "u.id", "r.studentId")
    .select(["r.id", "r.rating", "r.comment", "r.createdAt", "r.updatedAt", "r.studentId", "u.displayName", "u.avatarUrl"])
    .where("r.courseId", "=", courseId)
    .orderBy("r.id", "desc")
    .limit(50)
    .execute();
  const summary = (await ratingSummary(db, [courseId])).get(courseId) ?? { avg: 0, count: 0 };
  return {
    summary,
    items: rows.map((r) => ({
      id: r.id,
      name: r.displayName,
      avatarUrl: r.avatarUrl,
      rating: r.rating,
      comment: r.comment,
      createdAt: new Date(r.createdAt).toISOString(),
      edited: new Date(r.updatedAt).getTime() - new Date(r.createdAt).getTime() > 1000,
      mine: r.studentId === viewerId,
    })),
  };
}
