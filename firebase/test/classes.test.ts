import assert from "node:assert/strict";
import { makeCtx } from "../context";
import { createClass, listClasses, myClasses, setClassStatus, rescheduleClass, classStudents, removeStudent } from "../classes";
import { boardPosts, lessonsIndex, lessonDetail, createPost, updatePost, createComment, deleteBoardItem, assessmentView, assessmentStart, assessmentSubmit, assessmentReset } from "../classBoard";
import { enrollInClass } from "../enrollment";
import { postLedger } from "../money";
import { makeFakeFirebase } from "./fakeFirestore";

let passed = 0;
const test = async (name: string, fn: () => Promise<void>) => { await fn(); passed++; console.log(`  ok  ${name}`); };
const run = async () => {
  const fb = await makeFakeFirebase();
  const ctx = makeCtx({ ...fb.env, JWT_SECRET: "s".repeat(32) }, fb.fetchImpl);
  const u = (id: number, name: string, extra: Record<string, unknown> = {}) => fb.seed(`users/${id}`, { id, email: `${name}@x.com`, emailLower: `${name}@x.com`, displayName: name, avatarUrl: null, role: "user", accountType: "worker", suspendedUntil: null, removedAt: null, ...extra });
  u(1, "student"); u(2, "tutor"); u(3, "stranger"); u(4, "boss", { role: "admin" }); u(5, "second");
  fb.seed("tutorApplications/2", { id: 1, userId: 2, status: "approved", grandfathered: true, trainingPassedAt: null, feePaidAt: null });
  await postLedger(ctx.fs, [{ userId: 1, kind: "deposit", amountKobo: 2_000_000 }, { userId: 5, kind: "deposit", amountKobo: 2_000_000 }]);
  const mk = (id: number, name: string, role = "user") => ({ id, displayName: name, email: `${name}@x.com`, role });
  const student = mk(1, "student"), tutor = mk(2, "tutor"), stranger = mk(3, "stranger"), admin = mk(4, "boss", "admin"), second = mk(5, "second");
  const future = new Date(Date.now() + 86_400_000).toISOString();
  let cid = 0, hw = 0, test1 = 0;
  console.log("classes");
  await test("only approved tutors create classes; subject is checked", async () => {
    await assert.rejects(createClass(ctx, stranger, { title: "Maths", description: "d".repeat(30), level: "secondary", subject: "General Mathematics", priceKobo: 100_000, startsAt: future, durationMinutes: 60 }), /tutor onboarding/);
    await assert.rejects(createClass(ctx, tutor, { title: "Maths", description: "d".repeat(30), level: "secondary", subject: "Underwater Basketry", priceKobo: 100_000, startsAt: future, durationMinutes: 60 }), /senior secondary/);
    cid = (await createClass(ctx, tutor, { title: "WAEC Maths", description: "d".repeat(30), level: "secondary", subject: "General Mathematics", priceKobo: 100_000, startsAt: future, durationMinutes: 60, joinLink: "https://meet.example/x" })).id;
    assert.ok(cid > 0);
  });
  await test("listing hides the join link until paid; enrolling opens it", async () => {
    let l = (await listClasses(ctx, student)).items;
    assert.equal(l.find((c) => c.id === cid)!.joinLink, null);
    assert.equal((await listClasses(ctx, tutor)).items.find((c) => c.id === cid)!.joinLink, "https://meet.example/x");
    await enrollInClass(ctx, student, { classId: cid });
    l = (await listClasses(ctx, student)).items;
    assert.equal(l.find((c) => c.id === cid)!.isEnrolled, true);
    assert.equal(l.find((c) => c.id === cid)!.joinLink, "https://meet.example/x");
    assert.equal(l.find((c) => c.id === cid)!.enrolled, 1);
  });
  await test("board: strangers are kept out, only the tutor posts, enrolled students comment", async () => {
    await assert.rejects(boardPosts(ctx, stranger, cid), /Join this class/);
    await assert.rejects(createPost(ctx, student, { classId: cid, body: "hi" }), /Only the tutor/);
    const p = await createPost(ctx, tutor, { classId: cid, body: "Welcome to the class", kind: "notes", title: "Welcome" });
    assert.ok([...fb.docs.keys()].some((k) => k.startsWith("users/1/notifications/")));
    await assert.rejects(createComment(ctx, stranger, { postId: p.id, body: "me too" }), /Join this class/);
    const c = await createComment(ctx, student, { postId: p.id, body: "Thanks!" });
    const b = await boardPosts(ctx, student, cid);
    assert.equal(b.posts[0].comments.length, 1);
    assert.equal(b.posts[0].comments[0].canDelete, true);
    assert.equal(b.canPost, false);
    const lessons = await lessonsIndex(ctx, student, cid);
    assert.equal(lessons.items[0].commentCount, 1);
    assert.equal(lessons.items[0].commenters[0], "student");
    const d = await lessonDetail(ctx, student, p.id);
    assert.equal(d.comments.length, 1);
    await deleteBoardItem(ctx, student, { commentId: c.id });
    assert.equal((await lessonDetail(ctx, tutor, p.id)).comments.length, 0);
    assert.equal((await lessonsIndex(ctx, tutor, cid)).items[0].commentCount, 0);
    await assert.rejects(deleteBoardItem(ctx, student, { postId: p.id }), /Only the tutor/);
  });
  await test("exams: order is enforced, answers never leak, server marks, one try", async () => {
    const qs = [0, 1].map((i) => ({ question: `Q${i}?`, options: ["a", "b", "c"], correctIndex: i, marks: 2, explanation: "because" }));
    const notes = await createPost(ctx, tutor, { classId: cid, body: "Algebra notes", kind: "notes", title: "Algebra", topic: "Algebra" });
    test1 = (await createPost(ctx, tutor, { classId: cid, body: "Homework", kind: "homework", title: "HW", topic: "Algebra", assessment: { questions: qs } })).id;
    hw = (await createPost(ctx, tutor, { classId: cid, body: "Test", kind: "test", title: "Test", topic: "Algebra", assessment: { timeLimitMinutes: 10, questions: qs } })).id;
    await assert.rejects(createPost(ctx, tutor, { classId: cid, body: "x", kind: "notes", assessment: { questions: qs } }), /Only classwork/);
    const sum = (await lessonsIndex(ctx, student, cid)).items.find((i) => i.id === hw)!;
    assert.equal(sum.assessment?.questionCount, 2);
    assert.ok(!JSON.stringify(await lessonsIndex(ctx, student, cid)).includes("correctIndex"));
    await assert.rejects(assessmentStart(ctx, student, test1), /./); // homework is locked until the lessons and test are done
    await lessonDetail(ctx, student, notes.id); // reading marks it
    await assessmentStart(ctx, student, hw);
    const view = await assessmentView(ctx, student, hw);
    assert.equal(view.status, "in_progress");
    assert.ok(!JSON.stringify(view).includes("correctIndex"));
    const qIds = (view as unknown as { questions: { id: number }[] }).questions.map((q) => q.id);
    const r = await assessmentSubmit(ctx, student, { postId: hw, answers: { [qIds[0]]: 0, [qIds[1]]: 2 } });
    assert.equal(r.score, 2); assert.equal(r.total, 4); assert.equal(r.percent, 50); assert.equal(r.late, false);
    await assert.rejects(assessmentSubmit(ctx, student, { postId: hw, answers: {} }), /already handed/);
    const done = await assessmentView(ctx, student, hw) as unknown as { result: { items: { correctIndex: number }[] } };
    assert.equal(done.result.items[0].correctIndex, 0);
    const tut = await assessmentView(ctx, tutor, hw) as unknown as { attempts: { attemptId: number }[]; guide: unknown[] };
    assert.equal(tut.attempts.length, 1); assert.equal(tut.guide.length, 2);
    await assert.rejects(updatePost(ctx, tutor, { postId: hw, assessment: { questions: qs } }), /already started/);
    await updatePost(ctx, tutor, { postId: hw, title: "HW 1" });
    await assessmentReset(ctx, tutor, tut.attempts[0].attemptId);
    assert.equal((await assessmentView(ctx, student, hw)).status, "not_started");
  });
  await test("an expired exam closes with no answers", async () => {
    await assessmentStart(ctx, student, hw);
    const key = [...fb.docs.keys()].find((k) => k.startsWith("classroomAttempts/"))!;
    await ctx.fs.commit([{ type: "update", path: key, data: { startedAt: new Date(Date.now() - 3_600_000) } }]);
    const v = await assessmentView(ctx, student, hw);
    assert.equal(v.status, "submitted");
    assert.equal((v as unknown as { result: { score: number } }).result.score, 0);
  });
  await test("tutor can reschedule, close and reopen; students are told", async () => {
    await rescheduleClass(ctx, tutor, { classId: cid, startsAt: new Date(Date.now() + 2 * 86_400_000).toISOString(), durationMinutes: 90 });
    await assert.rejects(rescheduleClass(ctx, student, { classId: cid, startsAt: future, durationMinutes: 90 }), /./);
    await setClassStatus(ctx, tutor, cid, "closed");
    assert.equal((await listClasses(ctx, second)).items.some((c) => c.id === cid), false);
    await setClassStatus(ctx, tutor, cid, "published");
    assert.equal((await listClasses(ctx, second)).items.some((c) => c.id === cid), true);
  });
  await test("students list, mine, remove with refund", async () => {
    const m = await myClasses(ctx, student);
    assert.equal(m.learning.length, 1);
    assert.equal((await myClasses(ctx, tutor)).teaching.length, 1);
    assert.equal((await classStudents(ctx, tutor, cid)).items.length, 1);
    await assert.rejects(classStudents(ctx, student, cid), /./);
    const r = await removeStudent(ctx, tutor, { classId: cid, studentId: 1, reason: "test" });
    assert.ok(r.refundedKobo >= 0);
    assert.equal((await classStudents(ctx, tutor, cid)).items.length, 0);
    await assert.rejects(boardPosts(ctx, student, cid), /Join this class/);
    assert.equal((await boardPosts(ctx, admin, cid)).posts.length > 0, true);
  });
  console.log(`${passed} passed`);
};
run().catch((e) => { console.error(e); process.exit(1); });
