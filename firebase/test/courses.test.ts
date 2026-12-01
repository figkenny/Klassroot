import assert from "node:assert/strict";
import { makeCtx } from "../context";
import { createCourse, courseForEdit, courseReviews, deleteCourseReview, examStart, examSubmit, getCourse, getCourseExtras, lessonComplete, listCourses, myCourses, removeCourse, saveCourseExtras, saveCourseReview, updateCourse, verifyCertificate } from "../courses";
import { enrollInCourse } from "../enrollment";
import { postLedger } from "../money";
import { makeFakeFirebase } from "./fakeFirestore";

let passed = 0;
const test = async (name: string, fn: () => Promise<void>) => { await fn(); passed++; console.log(`  ok  ${name}`); };
const run = async () => {
  const fb = await makeFakeFirebase();
  const ctx = makeCtx({ ...fb.env, JWT_SECRET: "s".repeat(32) }, fb.fetchImpl);
  const u = (id: number, name: string, extra: Record<string, unknown> = {}) => fb.seed(`users/${id}`, { id, email: `${name}@x.com`, emailLower: `${name}@x.com`, displayName: name, avatarUrl: null, role: "user", accountType: "worker", suspendedUntil: null, removedAt: null, ...extra });
  u(1, "student"); u(2, "tutor"); u(3, "newbie"); u(4, "boss", { role: "admin" });
  fb.seed("tutorApplications/2", { id: 1, userId: 2, status: "approved", grandfathered: true, trainingPassedAt: null, feePaidAt: null });
  await postLedger(ctx.fs, [{ userId: 1, kind: "deposit", amountKobo: 2_000_000 }]);
  const student = { id: 1, displayName: "student", role: "user" }, tutor = { id: 2, displayName: "tutor", role: "user" }, newbie = { id: 3, displayName: "newbie", role: "user" }, admin = { id: 4, displayName: "boss", role: "admin" };
  const body = (extra = {}) => ({ title: "Learn Excel", description: "d".repeat(40), category: "Business", priceKobo: 100_000, examFeeKobo: 0, certificateFeeKobo: 0, passMarkPercent: 50, maxAttempts: 2, examMinutes: 30,
    lessons: [{ title: "Intro", content: "c".repeat(30) }, { title: "Formulas", content: "f".repeat(30) }],
    questions: [0, 1, 2].map((i) => ({ question: `Question ${i}?`, options: ["a", "b", "c"], correctIndex: i % 3 })), ...extra });
  let id = 0;
  console.log("courses");
  await test("only onboarded tutors create courses; admins are told", async () => {
    await assert.rejects(createCourse(ctx, newbie, body() as never), /onboarded tutors/);
    const r = await createCourse(ctx, tutor, body() as never);
    id = r.id;
    assert.equal(r.status, "published");
    assert.ok([...fb.docs.keys()].some((k) => k.startsWith("users/4/notifications/")), "an admin was told");
  });
  await test("the shop shows it; a stranger sees no lesson text or answers", async () => {
    const l = await listCourses(ctx, student);
    assert.equal(l.items[0].lessonCount, 2);
    assert.equal(l.items[0].isEnrolled, false);
    const c = await getCourse(ctx, student, id);
    assert.equal(c.access, false);
    assert.equal(c.lessons[0].content, null);
    assert.equal(c.questionCount, 3);
    assert.equal((await getCourse(ctx, tutor, id)).lessons[0].content?.length, 30);
    await assert.rejects(courseForEdit(ctx, student, id), /not found/);
  });
  await test("enrolling opens the lessons and counts the student", async () => {
    await enrollInCourse(ctx, student, { courseId: id });
    const c = await getCourse(ctx, student, id);
    assert.equal(c.access, true);
    assert.equal(c.enrolledCount, 1);
    assert.equal((await listCourses(ctx, student)).items[0].isEnrolled, true);
    await assert.rejects(examStart(ctx, student, id), /Finish all the lessons/);
  });
  await test("lessons complete once; the exam is graded on the server and issues one certificate", async () => {
    const lessons = (await getCourse(ctx, student, id)).lessons;
    for (const l of lessons) { await lessonComplete(ctx, student, { courseId: id, lessonId: l.id }); await lessonComplete(ctx, student, { courseId: id, lessonId: l.id }); }
    const s = await examStart(ctx, student, id);
    assert.equal(s.questions.length, 3);
    assert.ok(!JSON.stringify(s).includes("correctIndex"));
    assert.equal((await examStart(ctx, student, id)).attemptId, s.attemptId); // resumes, no re-roll
    const edit = await courseForEdit(ctx, tutor, id);
    const answers = s.questions.map((q) => ({ questionId: q.id, choice: edit.questions.find((e) => e.id === q.id)!.correctIndex }));
    const r = await examSubmit(ctx, student, { attemptId: s.attemptId, answers });
    assert.equal(r.passed, true);
    assert.equal(r.scorePercent, 100);
    assert.match(r.certificateCode!, /^JA-/);
    await assert.rejects(examSubmit(ctx, student, { attemptId: s.attemptId, answers }), /already submitted/);
    await assert.rejects(examStart(ctx, student, id), /already passed/);
    const v = await verifyCertificate(ctx, r.certificateCode!.toLowerCase());
    assert.equal(v.valid, true);
    assert.equal((await verifyCertificate(ctx, "JA-AAAA-BBBB-CCCC")).valid, false);
    const mine = await myCourses(ctx, student);
    assert.equal(mine.learning[0].passed, true);
    assert.equal(mine.learning[0].lessonsDone, 2);
    assert.equal(mine.teaching.length, 0);
    assert.equal((await myCourses(ctx, tutor)).teaching[0].enrolled, 1);
  });
  await test("a failed or timed-out attempt uses up attempts", async () => {
    const id2 = (await createCourse(ctx, tutor, body({ title: "Second course", maxAttempts: 1 }) as never)).id;
    await enrollInCourse(ctx, student, { courseId: id2 });
    for (const l of (await getCourse(ctx, student, id2)).lessons) await lessonComplete(ctx, student, { courseId: id2, lessonId: l.id });
    const s = await examStart(ctx, student, id2);
    const r = await examSubmit(ctx, student, { attemptId: s.attemptId, answers: [] });
    assert.equal(r.passed, false);
    assert.equal(r.attemptsLeft, 0);
    await assert.rejects(examStart(ctx, student, id2), /used all your attempts/);
  });
  await test("reviews: one per enrolment, editable, deletable, and only for learners", async () => {
    await assert.rejects(saveCourseReview(ctx, newbie, { courseId: id, rating: 5, comment: "" }), /Enroll/);
    await saveCourseReview(ctx, student, { courseId: id, rating: 4, comment: "good" });
    await saveCourseReview(ctx, student, { courseId: id, rating: 5, comment: "great" });
    const r = await courseReviews(ctx, student, id);
    assert.equal(r.items.length, 1);
    assert.deepEqual([r.summary.avg, r.summary.count, r.hasMine, r.canReview], [5, 1, true, true]);
    assert.equal((await getCourse(ctx, student, id)).rating?.count, 1);
    await deleteCourseReview(ctx, student, id);
    assert.equal((await courseReviews(ctx, student, id)).items.length, 0);
  });
  await test("extras keep outcomes inside the course and quizzes with the lessons", async () => {
    const lessons = (await courseForEdit(ctx, tutor, id)).lessons;
    await assert.rejects(getCourseExtras(ctx, student, id), /not found/);
    await saveCourseExtras(ctx, tutor, { courseId: id, estimatedMinutes: 90, requirements: " a laptop ", outcomes: [{ text: "Use formulas", lessonIds: [lessons[1].id, 999] }], quizzes: [{ lessonId: lessons[0].id, questions: [{ question: "1+1?", options: ["1", "2"], correctIndex: 1, explanation: "maths" }] }] });
    const x = await getCourseExtras(ctx, tutor, id);
    assert.equal(x.requirements, "a laptop");
    assert.deepEqual(x.outcomes[0].lessonIds, [lessons[1].id]);
    assert.equal(x.lessons[0].questions.length, 1);
    const c = await getCourse(ctx, student, id);
    assert.deepEqual(c.outcomes, ["Use formulas"]);
    assert.equal(c.lessons[0].quizQuestions, 1);
    assert.equal(c.estimatedMinutes, 90);
  });
  await test("editing keeps enrolled students' progress; removing archives a sold course and deletes an unsold one", async () => {
    const e = await courseForEdit(ctx, tutor, id);
    const r = await updateCourse(ctx, tutor, { ...(e as never as ReturnType<typeof body>), id, title: "Learn Excel v2", lessons: [e.lessons[0], { title: "New", content: "n".repeat(30) }] as never, questions: e.questions as never });
    assert.equal(r.status, "published");
    const c = await getCourse(ctx, student, id);
    assert.equal(c.title, "Learn Excel v2");
    assert.equal(c.lessons.length, 2);
    assert.equal(c.lessons[0].completed, true); // progress on the kept lesson survives
    assert.equal((await removeCourse(ctx, tutor, id)).result, "archived");
    assert.equal((await listCourses(ctx, newbie)).items.some((i) => i.id === id), false);
    assert.equal((await getCourse(ctx, student, id)).access, true); // students keep it
    const fresh = (await createCourse(ctx, admin, body({ title: "Admin course" }) as never)).id;
    assert.equal((await removeCourse(ctx, admin, fresh)).result, "deleted");
    await assert.rejects(getCourse(ctx, student, fresh), /not found/);
  });
};
run().then(() => console.log(`\n${passed} passed`)).catch((e) => { console.error(e); process.exit(1); });
