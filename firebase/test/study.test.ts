import assert from "node:assert/strict";
import { makeCtx } from "../context";
import { answerLessonQuiz, answerReview, courseProgress, dueReviews, learningOverview, lessonAttemptDetail, listLessonAttempts, startLessonQuiz } from "../study";
import { makeFakeFirebase } from "./fakeFirestore";

let passed = 0;
const test = async (name: string, fn: () => Promise<void>) => { await fn(); passed++; console.log(`  ok  ${name}`); };
const run = async () => {
  const fb = await makeFakeFirebase();
  const ctx = makeCtx({ ...fb.env, JWT_SECRET: "s".repeat(32) }, fb.fetchImpl);
  const learner = { id: 1 }, other = { id: 2 };
  fb.seed("courses/10", { id: 10, creatorId: 9, title: "Excel", status: "published", priceKobo: 0, lessonCount: 2, enrolledCount: 1, outcomes: [{ id: 1, text: "Use formulas", lessonIds: [100] }] });
  fb.seed("courseLessons/100", { id: 100, courseId: 10, position: 1, title: "Intro" });
  fb.seed("courseLessons/101", { id: 101, courseId: 10, position: 2, title: "Formulas" });
  fb.seed("courseEnrollments/10_1", { id: 7, courseId: 10, studentId: 1 });
  const q = (id: number, pos: number, correct: number) => fb.seed(`lessonQuizQuestions/${id}`, { id, courseId: 10, lessonId: 100, position: pos, question: `Q${id}?`, options: ["a", "b", "c"], correctIndex: correct, explanation: `because ${id}`, active: true });
  q(1, 1, 0); q(2, 2, 1);
  console.log("study");
  await test("a quiz needs enrolment and a finished lesson; answers never leak at the start", async () => {
    await assert.rejects(startLessonQuiz(ctx, other, { courseId: 10, lessonId: 100 }), /Enroll/);
    await assert.rejects(startLessonQuiz(ctx, learner, { courseId: 10, lessonId: 100 }), /Finish the lesson/);
    fb.seed("lessonProgress/7_100", { enrollmentId: 7, lessonId: 100 });
    const s = await startLessonQuiz(ctx, learner, { courseId: 10, lessonId: 100 });
    assert.equal(s.total, 2); assert.equal(s.questions.length, 2);
    assert.ok(!JSON.stringify(s).includes("correctIndex"));
    assert.equal((await startLessonQuiz(ctx, learner, { courseId: 10, lessonId: 100 })).attemptId, s.attemptId, "resumes");
  });
  await test("one answer at a time: a miss reveals the answer and schedules a review; finishing scores it", async () => {
    const s = await startLessonQuiz(ctx, learner, { courseId: 10, lessonId: 100 });
    await assert.rejects(answerLessonQuiz(ctx, other, { attemptId: s.attemptId, questionId: 1, choice: 0 }), /not found/);
    const a1 = await answerLessonQuiz(ctx, learner, { attemptId: s.attemptId, questionId: 1, choice: 0 });
    assert.equal(a1.correct, true); assert.equal(a1.correctIndex, null); assert.equal(a1.finished, false);
    await assert.rejects(answerLessonQuiz(ctx, learner, { attemptId: s.attemptId, questionId: 1, choice: 0 }), /already answered/);
    assert.equal((await startLessonQuiz(ctx, learner, { courseId: 10, lessonId: 100 })).questions.length, 1, "only the unanswered one remains");
    const a2 = await answerLessonQuiz(ctx, learner, { attemptId: s.attemptId, questionId: 2, choice: 2 });
    assert.equal(a2.correct, false); assert.equal(a2.correctIndex, 1); assert.equal(a2.finished, true); assert.equal(a2.score, 1);
    await assert.rejects(answerLessonQuiz(ctx, learner, { attemptId: s.attemptId, questionId: 2, choice: 1 }), /already finished/);
    const list = await listLessonAttempts(ctx, learner, { courseId: 10, lessonId: 100 });
    assert.equal(list.length, 1); assert.equal(list[0].score, 1);
    const d = await lessonAttemptDetail(ctx, learner, s.attemptId);
    assert.equal(d.finished, true); assert.equal(d.answers.length, 2); assert.equal(d.answers[1].correct, false);
    await assert.rejects(lessonAttemptDetail(ctx, other, s.attemptId), /not found/);
  });
  await test("review: the missed question is not due yet, then is, and mastery follows the boxes", async () => {
    const r0 = await dueReviews(ctx, learner, {});
    assert.equal(r0.stats.total, 1); assert.equal(r0.stats.due, 0); assert.equal(r0.stats.upcoming, 1); assert.ok(r0.stats.nextDueAt);
    const later = new Date(Date.now() + 40 * 86_400_000);
    const r1 = await dueReviews(ctx, learner, { courseId: 10 }, later);
    assert.equal(r1.stats.due, 1); assert.equal(r1.cards[0].question, "Q2?"); assert.ok(!JSON.stringify(r1).includes("correctIndex"));
    await assert.rejects(answerReview(ctx, learner, { cardId: r1.cards[0].cardId, choice: 1 }), /isn't due yet/);
    await assert.rejects(answerReview(ctx, other, { cardId: r1.cards[0].cardId, choice: 1 }, later), /not found/);
    const ans = await answerReview(ctx, learner, { cardId: r1.cards[0].cardId, choice: 1 }, later);
    assert.equal(ans.correct, true); assert.equal(ans.correctIndex, 1);
    assert.equal((await dueReviews(ctx, learner, {}, later)).stats.due, 0);
  });
  await test("progress and overview summarise the course", async () => {
    const p = await courseProgress(ctx, learner, 10);
    assert.equal(p.lessonsTotal, 2); assert.equal(p.lessonsDone, 1);
    assert.equal(p.lessons[0].quizQuestions, 2); assert.equal(p.lessons[0].best?.score, 1);
    assert.equal(p.outcomes[0].text, "Use formulas");
    assert.equal(p.exam.passed, false);
    const o = await learningOverview(ctx, learner);
    assert.equal(o.courses[0].title, "Excel"); assert.equal(o.courses[0].lessonsDone, 1); assert.equal(o.courses[0].quizAttempts, 1);
    await assert.rejects(courseProgress(ctx, other, 10), /Enroll/);
  });
  console.log(`${passed} passed`);
};
run().catch((e) => { console.error(e); process.exit(1); });
