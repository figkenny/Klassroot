import assert from "node:assert/strict";
import { makeCtx } from "../context";
import { classQuestions, classwork, examQuestions, lessonDraft, research, teach } from "../tutorAssistant";
import { makeFakeFirebase } from "./fakeFirestore";

let passed = 0;
const test = async (name: string, fn: () => Promise<void>) => { await fn(); passed++; console.log(`  ok  ${name}`); };
const run = async () => {
  const fb = await makeFakeFirebase();
  const replies: string[] = [];
  let calls = 0;
  const fetchImpl: typeof fetch = async (input, init) => {
    if (String(input) === "https://api.anthropic.com/v1/messages") {
      calls++;
      const text = replies.length ? replies.shift()! : "{}";
      return new Response(JSON.stringify({ content: [{ type: "text", text }] }), { status: 200 });
    }
    return fb.fetchImpl(input, init);
  };
  const ctx = makeCtx({ ...fb.env, JWT_SECRET: "s".repeat(32), ANTHROPIC_API_KEY: "k" }, fetchImpl);
  const u = (id: number, name: string, extra: Record<string, unknown> = {}) => fb.seed(`users/${id}`, { id, email: `${name}@x.com`, emailLower: `${name}@x.com`, displayName: name, role: "user", accountType: "worker", ...extra });
  u(1, "tutor"); u(2, "student"); u(3, "boss", { role: "admin" });
  fb.seed("tutorApplications/1", { id: 1, userId: 1, status: "approved", grandfathered: true });
  fb.seed("classrooms/1", { id: 1, tutorId: 1, title: "WAEC Maths" });
  fb.seed("classEnrollments/1_2", { id: 1, classroomId: 1, studentId: 2 });
  const tutor = { id: 1, role: "user" }, student = { id: 2, role: "user" }, admin = { id: 3, role: "admin" };
  const qJson = '{"questions":[{"question":"What is 3 x 3?","options":["6","9","12","8"],"correctIndex":1,"explanation":"3 times 3 is 9."}]}';
  console.log("tutor assistant");

  await test("class questions: only the class's tutor, validated and shuffled, and the count is logged", async () => {
    replies.push(qJson);
    const r = await classQuestions(ctx, tutor, { classId: 1, topic: "Multiplication", level: "beginner", count: 3, material: "" });
    assert.equal(r.questions[0].options[r.questions[0].correctIndex], "9");
    await assert.rejects(classQuestions(ctx, student, { classId: 1, topic: "x y z", level: "beginner", count: 3, material: "" }), /Only this class's tutor/);
    await assert.rejects(classQuestions(ctx, admin, { classId: 1, topic: "x y z", level: "beginner", count: 3, material: "" }), /Only this class's tutor/);
    await assert.rejects(classQuestions(ctx, tutor, { classId: 9, topic: "x y z", level: "beginner", count: 3, material: "" }), /Class not found/);
    assert.equal([...fb.docs.keys()].filter((k) => k.startsWith("aiUsage/")).length, 1);
  });
  await test("class post: a lesson that is too short is asked for again once, and the fuller draft wins", async () => {
    const long = Array.from({ length: 560 }, (_, i) => `word${i}`).join(" ");
    replies.push(JSON.stringify({ title: "Algebra", text: "Too short but more than thirty characters here." }), JSON.stringify({ title: "Algebra basics", text: long }));
    const before = calls;
    const r = await classwork(ctx, tutor, { classId: 1, kind: "notes", topic: "Algebra", level: "beginner", count: 5, withAnswers: false, extra: "" });
    assert.equal(calls - before, 2); assert.equal(r.title, "Algebra basics"); assert.ok(r.text.split(/\s+/).length >= 500);
    replies.push(JSON.stringify({ title: "Test", text: "1. What is 2+2? (2 marks)\n2. Name a prime. (2 marks)" }));
    const t = await classwork(ctx, tutor, { classId: 1, kind: "test", topic: "Numbers", level: "beginner", count: 2, withAnswers: true, extra: "" });
    assert.equal(t.title, "Test");
    replies.push("not json");
    await assert.rejects(classwork(ctx, tutor, { classId: 1, kind: "test", topic: "Numbers", level: "beginner", count: 2, withAnswers: false, extra: "" }), /couldn't be read/);
  });
  await test("course lesson drafts: outline and lesson, with web sources when asked", async () => {
    replies.push('{"lessons":[{"title":"Intro","summary":"Start"},{"title":"Next","summary":"More"},{"title":"End","summary":"Done"}]}');
    const o = await lessonDraft(ctx, tutor, { mode: "outline", topic: "Baking", level: "beginner", length: "medium", lessonCount: 3, notes: "", useWebSearch: false });
    assert.equal(o.mode, "outline"); assert.equal(o.mode === "outline" && o.lessons.length, 3);
    replies.push('{"title":"Bread","content":"Heading\\nSome text about bread."}');
    const l = await lessonDraft(ctx, tutor, { mode: "lesson", topic: "Bread", level: "beginner", length: "short", lessonCount: 3, notes: "", useWebSearch: false });
    assert.equal(l.mode === "lesson" && l.title, "Bread");
    replies.push("garbage");
    await assert.rejects(lessonDraft(ctx, tutor, { mode: "lesson", topic: "Bread", level: "beginner", length: "short", lessonCount: 3, notes: "", useWebSearch: false }), /couldn't be read/);
  });
  await test("exam questions skip ones already written; research returns an answer; non-tutors are refused", async () => {
    replies.push('{"questions":[{"question":"Already here","options":["a","b","c","d"],"correctIndex":0},{"question":"Fresh question one","options":["a","b","c","d"],"correctIndex":2}]}');
    const q = await examQuestions(ctx, tutor, { material: "x".repeat(40), count: 5, difficulty: "easy", avoid: ["already here"] });
    assert.deepEqual(q.questions.map((x) => x.question), ["Fresh question one"]);
    replies.push("Short answer\n- point one");
    assert.match((await research(ctx, admin, "How do plants make food?")).answer, /point one/);
    await assert.rejects(research(ctx, student, "How do plants make food?"), /approved tutors and admins/);
    await assert.rejects(examQuestions(ctx, student, { material: "x".repeat(40), count: 5, difficulty: "easy", avoid: [] }), /approved tutors/);
  });
  await test("teach: explanation plus a cleaned diagram (or none when switched off)", async () => {
    replies.push(JSON.stringify({ title: "Pythagoras", explanation: "Goal: find the longest side of a right triangle. ".repeat(3), diagram: { title: "Triangle", items: [{ t: "line", x1: 10, y1: 10, x2: 100, y2: 10 }, { t: "evil", x: 1 }] } }));
    const r = await teach(ctx, tutor, { topic: "Pythagoras", subject: "maths", level: "beginner", withDiagram: true, notes: "" });
    assert.equal(r.title, "Pythagoras"); assert.ok(r.diagram); assert.equal(r.diagram!.items.length, 1);
    replies.push(JSON.stringify({ title: "Acids", explanation: "Acids taste sour and turn litmus red. ".repeat(3) }));
    assert.equal((await teach(ctx, tutor, { topic: "Acids", subject: "chemistry", level: "beginner", withDiagram: false, notes: "" })).diagram, null);
  });
  console.log(`\n${passed} passed`);
};
run().catch((e) => { console.error("FAILED:", e); process.exit(1); });
