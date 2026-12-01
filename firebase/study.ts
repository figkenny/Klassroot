// Learning records: lesson quizzes, spaced review ("come back to the ones you missed") and course progress.
// Every function only touches records of the signed-in learner's own enrolment.
// Documents: lessonQuizAttempts/{id}, lessonQuizAnswers/{attemptId}_{questionId}, reviewCards/{enrollmentId}_{questionId}.
import { HttpError } from "../helpers/HttpError";
import { markAttempts, outcomeProgress, scheduleAfterMiss, scheduleAfterReview } from "../helpers/studyRules";
import { C } from "./collections";
import type { Ctx } from "./context";
import { nextNumericId } from "./counters";
import type { CourseDoc } from "./courses";

type Actor = { id: number };
type Enr = { id: number; courseId: number; studentId: number };
type QuizQ = { id: number; courseId: number; lessonId: number; position: number; question: string; options: string[]; correctIndex: number; explanation: string; active: boolean };
type QAttempt = { id: number; enrollmentId: number; courseId: number; studentId: number; lessonId: number; total: number; score: number | null; startedAt: Date; submittedAt: Date | null };
type QAnswer = { id: number; attemptId: number; questionId: number; questionText: string; chosenText: string; correctText: string; choice: number; correct: boolean; explanation: string; answeredAt: Date };
type Card = { id: number; enrollmentId: number; courseId: number; studentId: number; questionId: number; lessonId: number; box: number; dueAt: Date; masteredAt: Date | null; lastAnsweredAt: Date | null; timesSeen: number; timesCorrect: number };
const iso = (d: Date) => new Date(d).toISOString();
const attemptPath = (id: number) => `lessonQuizAttempts/${id}`;

export async function ownEnrollment(ctx: Ctx, userId: number, courseId: number): Promise<Enr> {
  const e = (await ctx.fs.get<Enr>(`${C.courseEnrollments}/${courseId}_${userId}`))?.data;
  if (!e) throw new HttpError(403, "Enroll in this course first.");
  return e;
}

// ---- lesson quizzes ----
// Starts (or resumes) a quiz for a lesson the learner has finished. Never includes answers or explanations.
export async function startLessonQuiz(ctx: Ctx, actor: Actor, input: { courseId: number; lessonId: number }) {
  const enr = await ownEnrollment(ctx, actor.id, input.courseId);
  const lesson = (await ctx.fs.get<{ id: number; courseId: number }>(`${C.courseLessons}/${input.lessonId}`))?.data;
  if (!lesson || lesson.courseId !== input.courseId) throw new HttpError(404, "Lesson not found");
  if (!(await ctx.fs.get(`${C.lessonProgress}/${enr.id}_${lesson.id}`))) throw new HttpError(400, "Finish the lesson first, then take its quiz.");
  const questions = (await ctx.fs.query<QuizQ>(C.lessonQuizQuestions, { where: [["lessonId", "==", lesson.id], ["active", "==", true]], limit: 100 })).map((d) => d.data).sort((a, b) => a.position - b.position);
  if (questions.length === 0) throw new HttpError(400, "This lesson has no quiz.");
  let attempt = (await ctx.fs.query<QAttempt>("lessonQuizAttempts", { where: [["enrollmentId", "==", enr.id], ["lessonId", "==", lesson.id], ["submittedAt", "==", null]], limit: 5 })).map((d) => d.data).sort((a, b) => b.id - a.id)[0];
  if (!attempt) {
    attempt = await ctx.fs.transaction(async (tx) => {
      const id = await nextNumericId(tx, "lessonQuizAttempts");
      const a: QAttempt = { id, enrollmentId: enr.id, courseId: enr.courseId, studentId: actor.id, lessonId: lesson.id, total: questions.length, score: null, startedAt: new Date(), submittedAt: null };
      tx.write({ type: "set", path: attemptPath(id), mustNotExist: true, data: a });
      return a;
    });
  } else if (attempt.total !== questions.length) {
    await ctx.fs.commit([{ type: "update", path: attemptPath(attempt.id), data: { total: questions.length } }]);
    attempt = { ...attempt, total: questions.length };
  }
  const answered = new Set((await ctx.fs.query<QAnswer>(C.lessonQuizAnswers, { where: [["attemptId", "==", attempt.id]], limit: 200 })).map((a) => a.data.questionId));
  return { attemptId: attempt.id, total: questions.length, answered: answered.size, questions: questions.filter((q) => !answered.has(q.id)).map((q) => ({ id: q.id, question: q.question, options: q.options })) };
}

// Saves ONE answer and only then tells the learner whether it was right. A wrong answer is also scheduled for review.
export async function answerLessonQuiz(ctx: Ctx, actor: Actor, input: { attemptId: number; questionId: number; choice: number }, now = new Date()) {
  const attempt = (await ctx.fs.get<QAttempt>(attemptPath(input.attemptId)))?.data;
  if (!attempt || attempt.studentId !== actor.id) throw new HttpError(404, "Quiz attempt not found");
  if (attempt.submittedAt) throw new HttpError(409, "This quiz attempt is already finished.");
  const q = (await ctx.fs.get<QuizQ>(`${C.lessonQuizQuestions}/${input.questionId}`))?.data;
  if (!q || q.lessonId !== attempt.lessonId || !q.active) throw new HttpError(404, "Question not found");
  if (!Number.isInteger(input.choice) || input.choice < 0 || input.choice >= q.options.length) throw new HttpError(400, "Choose one of the options.");
  const correct = input.choice === q.correctIndex;
  const out = await ctx.fs.transaction(async (tx) => {
    const aPath = `${C.lessonQuizAnswers}/${attempt.id}_${q.id}`;
    if (await tx.get(aPath)) throw new HttpError(409, "You already answered this question.");
    const cur = (await tx.get<QAttempt>(attemptPath(attempt.id)))!.data;
    if (cur.submittedAt) throw new HttpError(409, "This quiz attempt is already finished.");
    const id = await nextNumericId(tx, "lessonQuizAnswers");
    tx.write({ type: "set", path: aPath, mustNotExist: true, data: { id, attemptId: attempt.id, questionId: q.id, questionText: q.question, chosenText: q.options[input.choice], correctText: q.options[q.correctIndex] ?? "", choice: input.choice, correct, explanation: q.explanation, answeredAt: now } satisfies QAnswer });
    if (!correct) {
      const s = scheduleAfterMiss(now);
      const cPath = `reviewCards/${attempt.enrollmentId}_${q.id}`;
      const ex = await tx.get<Card>(cPath);
      if (ex) tx.write({ type: "update", path: cPath, data: { box: s.box, dueAt: s.dueAt, masteredAt: null } });
      else tx.write({ type: "set", path: cPath, mustNotExist: true, data: { id: await nextNumericId(tx, "reviewCards"), enrollmentId: attempt.enrollmentId, courseId: attempt.courseId, studentId: actor.id, questionId: q.id, lessonId: q.lessonId, box: s.box, dueAt: s.dueAt, masteredAt: null, lastAnsweredAt: null, timesSeen: 0, timesCorrect: 0 } satisfies Card });
    }
    const prior = await tx.query<QAnswer>(C.lessonQuizAnswers, { where: [["attemptId", "==", attempt.id]], limit: 200 });
    const n = prior.length + 1, ok = prior.filter((p) => p.data.correct).length + (correct ? 1 : 0);
    const finished = n >= cur.total;
    if (finished) tx.write({ type: "update", path: attemptPath(attempt.id), data: { submittedAt: now, score: ok } });
    return { n, ok, finished, total: cur.total };
  });
  return {
    correct,
    // the right answer is only revealed after a WRONG answer (a learner who got it right already knows it)
    correctIndex: correct ? null : q.correctIndex, correctText: correct ? null : q.options[q.correctIndex] ?? null, explanation: q.explanation,
    finished: out.finished, score: out.finished ? out.ok : null, total: out.total, answered: out.n,
  };
}

export async function listLessonAttempts(ctx: Ctx, actor: Actor, input: { courseId: number; lessonId: number }) {
  const enr = await ownEnrollment(ctx, actor.id, input.courseId);
  const rows = (await ctx.fs.query<QAttempt>("lessonQuizAttempts", { where: [["enrollmentId", "==", enr.id], ["lessonId", "==", input.lessonId]], limit: 200 })).map((d) => d.data).sort((a, b) => b.id - a.id).slice(0, 50);
  return markAttempts(rows.map((r) => ({ id: r.id, score: r.score ?? 0, total: r.total, startedAt: iso(r.startedAt), submittedAt: r.submittedAt ? iso(r.submittedAt) : null })));
}

export async function lessonAttemptDetail(ctx: Ctx, actor: Actor, attemptId: number) {
  const a = (await ctx.fs.get<QAttempt>(attemptPath(attemptId)))?.data;
  if (!a || a.studentId !== actor.id) throw new HttpError(404, "Quiz attempt not found");
  const answers = (await ctx.fs.query<QAnswer>(C.lessonQuizAnswers, { where: [["attemptId", "==", a.id]], limit: 200 })).map((d) => d.data).sort((x, y) => x.id - y.id);
  return { id: a.id, score: a.score, total: a.total, finished: a.submittedAt !== null, answers: answers.map((x) => ({ id: x.id, questionText: x.questionText, chosenText: x.chosenText, correctText: x.correctText, correct: x.correct, explanation: x.explanation })) };
}

// ---- spaced review ----
const cardWhere = (userId: number, courseId?: number): [string, "==", unknown][] => [["studentId", "==", userId], ...(courseId ? ([["courseId", "==", courseId]] as [string, "==", unknown][]) : [])];
export async function dueReviews(ctx: Ctx, actor: Actor, input: { courseId?: number }, now = new Date()) {
  const base = cardWhere(actor.id, input.courseId);
  const agg = (extra: [string, "==" | "<=" | ">", unknown][]) => ctx.fs.aggregate("reviewCards", { where: [...base, ...extra] }, [{ alias: "n", count: true }]).then((r) => r.n);
  const [due, upcoming, total, next, dueRows] = await Promise.all([
    agg([["masteredAt", "==", null], ["dueAt", "<=", now]]),
    agg([["masteredAt", "==", null], ["dueAt", ">", now]]),
    agg([]),
    ctx.fs.query<Card>("reviewCards", { where: [...base, ["masteredAt", "==", null], ["dueAt", ">", now]], orderBy: [["dueAt", "asc"]], limit: 1 }),
    ctx.fs.query<Card>("reviewCards", { where: [...base, ["masteredAt", "==", null], ["dueAt", "<=", now]], orderBy: [["dueAt", "asc"]], limit: 20 }),
  ]);
  const cards = dueRows.map((d) => d.data);
  const qs = await Promise.all(cards.map((c) => ctx.fs.get<QuizQ>(`${C.lessonQuizQuestions}/${c.questionId}`)));
  const lessons = await Promise.all(cards.map((c) => ctx.fs.get<{ title: string }>(`${C.courseLessons}/${c.lessonId}`)));
  const courses = await Promise.all(cards.map((c) => ctx.fs.get<{ title: string }>(`${C.courses}/${c.courseId}`)));
  const out = [] as { cardId: number; question: string; options: string[]; box: number; lessonTitle: string; courseTitle: string; courseId: number }[];
  cards.forEach((c, i) => { const q = qs[i]?.data; if (q && q.active) out.push({ cardId: c.id, question: q.question, options: q.options, box: c.box, lessonTitle: lessons[i]?.data.title ?? "", courseTitle: courses[i]?.data.title ?? "", courseId: c.courseId }); });
  return { stats: { due, upcoming, mastered: Math.max(0, total - due - upcoming), total, nextDueAt: next[0] ? iso(next[0].data.dueAt) : null }, cards: out };
}

export async function answerReview(ctx: Ctx, actor: Actor, input: { cardId: number; choice: number }, now = new Date()) {
  const row = (await ctx.fs.query<Card>("reviewCards", { where: [["id", "==", input.cardId]], limit: 1 }))[0];
  const q = row ? (await ctx.fs.get<QuizQ>(`${C.lessonQuizQuestions}/${row.data.questionId}`))?.data : null;
  if (!row || row.data.studentId !== actor.id || !q || !q.active) throw new HttpError(404, "Review question not found");
  const card = row.data;
  if (card.masteredAt) throw new HttpError(409, "You already mastered this question.");
  if (new Date(card.dueAt).getTime() > now.getTime()) throw new HttpError(400, "This question isn't due yet.");
  if (!Number.isInteger(input.choice) || input.choice < 0 || input.choice >= q.options.length) throw new HttpError(400, "Choose one of the options.");
  const correct = input.choice === q.correctIndex;
  const s = scheduleAfterReview(card.box, correct, now);
  await ctx.fs.transaction(async (tx) => {
    const cur = (await tx.get<Card>(row.path))!.data;
    if (cur.masteredAt || new Date(cur.dueAt).getTime() > now.getTime()) throw new HttpError(409, "This question was already answered.");
    tx.write({ type: "update", path: row.path, data: { box: s.box, dueAt: s.dueAt, masteredAt: s.mastered ? now : null, lastAnsweredAt: now, timesSeen: (cur.timesSeen ?? 0) + 1, timesCorrect: (cur.timesCorrect ?? 0) + (correct ? 1 : 0) } });
  });
  return { correct, correctIndex: q.correctIndex, correctText: q.options[q.correctIndex] ?? "", explanation: q.explanation, mastered: s.mastered, nextDueAt: s.mastered ? null : iso(s.dueAt) };
}

// ---- progress ----
export async function courseProgress(ctx: Ctx, actor: Actor, courseId: number) {
  const enr = await ownEnrollment(ctx, actor.id, courseId);
  const course = (await ctx.fs.get<CourseDoc>(`${C.courses}/${courseId}`))?.data;
  const [lessonRows, done, qRows, attemptRows, due, exams, cert] = await Promise.all([
    ctx.fs.query<{ id: number; title: string; position: number }>(C.courseLessons, { where: [["courseId", "==", courseId]], limit: 200 }),
    ctx.fs.query<{ lessonId: number }>(C.lessonProgress, { where: [["enrollmentId", "==", enr.id]], limit: 500 }),
    ctx.fs.query<QuizQ>(C.lessonQuizQuestions, { where: [["courseId", "==", courseId], ["active", "==", true]], limit: 1000 }),
    ctx.fs.query<QAttempt>("lessonQuizAttempts", { where: [["enrollmentId", "==", enr.id]], limit: 1000 }),
    dueReviews(ctx, actor, { courseId }),
    ctx.fs.query<{ passed: boolean | null; scorePercent: number | null }>(C.examAttempts, { where: [["enrollmentId", "==", enr.id]], limit: 100 }),
    ctx.fs.get<{ code: string }>(`${C.certificates}/${enr.id}`),
  ]);
  const lessons = lessonRows.map((d) => d.data).sort((a, b) => a.position - b.position);
  const completed = new Set(done.map((d) => d.data.lessonId));
  const qn = new Map<number, number>();
  for (const q of qRows) qn.set(q.data.lessonId, (qn.get(q.data.lessonId) ?? 0) + 1);
  const attempts = attemptRows.map((d) => d.data).filter((a) => a.submittedAt);
  const perLesson = lessons.map((l) => {
    const marked = markAttempts(attempts.filter((a) => a.lessonId === l.id).map((a) => ({ id: a.id, score: a.score ?? 0, total: a.total, submittedAt: a.submittedAt })));
    const latest = marked.find((m) => m.isLatest), best = marked.find((m) => m.isBest);
    return { lessonId: l.id, title: l.title, completed: completed.has(l.id), quizQuestions: qn.get(l.id) ?? 0, attempts: marked.length, latest: latest ? { score: latest.score, total: latest.total } : null, best: best ? { score: best.score, total: best.total } : null };
  });
  const quizBest = new Map<number, number>();
  for (const p of perLesson) if (p.quizQuestions > 0) quizBest.set(p.lessonId, p.best ? (p.best.score ?? 0) / p.best.total : 0);
  const outcomes = (course?.outcomes ?? []).map((o) => ({ id: o.id, text: o.text, ...outcomeProgress(o.lessonIds, completed, quizBest) }));
  const scores = exams.map((e) => e.data.scorePercent).filter((s): s is number => s !== null);
  return {
    lessonsDone: perLesson.filter((p) => p.completed).length, lessonsTotal: lessons.length, lessons: perLesson, review: due.stats, outcomes,
    exam: { attempts: exams.length, passed: exams.some((e) => e.data.passed === true), bestScore: scores.length ? Math.max(...scores) : null, certificateCode: cert?.data.code ?? null },
  };
}

// A short summary of every course the learner is enrolled in (for the "My learning" and "Progress" views)
export async function learningOverview(ctx: Ctx, actor: Actor) {
  const enrolls = (await ctx.fs.query<Enr>(C.courseEnrollments, { where: [["studentId", "==", actor.id]], limit: 200 })).map((d) => d.data).sort((a, b) => b.id - a.id).slice(0, 50);
  const courses = await Promise.all(enrolls.map(async (e) => {
    const c = (await ctx.fs.get<CourseDoc>(`${C.courses}/${e.courseId}`))?.data;
    const [lessonsDone, quizAttempts, passed] = await Promise.all([
      ctx.fs.aggregate(C.lessonProgress, { where: [["enrollmentId", "==", e.id]] }, [{ alias: "n", count: true }]),
      ctx.fs.query<QAttempt>("lessonQuizAttempts", { where: [["enrollmentId", "==", e.id]], limit: 500 }),
      ctx.fs.query(C.examAttempts, { where: [["enrollmentId", "==", e.id], ["passed", "==", true]], limit: 1 }),
    ]);
    return { courseId: e.courseId, title: c?.title ?? "Course", lessonsTotal: c?.lessonCount ?? 0, lessonsDone: lessonsDone.n, quizAttempts: quizAttempts.filter((a) => a.data.submittedAt).length, examPassed: passed.length > 0 };
  }));
  return { courses, review: (await dueReviews(ctx, actor, {})).stats };
}
