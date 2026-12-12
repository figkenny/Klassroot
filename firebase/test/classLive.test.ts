import assert from "node:assert/strict";
import { makeCtx } from "../context";
import { endLive, listLiveMessages, listLiveSessions, sendLive, startLive } from "../classLive";
import { makeFakeFirebase } from "./fakeFirestore";
import { sendSchema } from "../../endpoints/class/live.schema";

async function run() {
  const fb = await makeFakeFirebase();
  const ctx = makeCtx({ ...fb.env, JWT_SECRET: "x".repeat(32) }, fb.fetchImpl);
  const tutor = { id: 1, role: "user" }, student = { id: 2, role: "user" }, stranger = { id: 3, role: "user" }, admin = { id: 4, role: "admin" };
  fb.seed("classrooms/10", { id: 10, tutorId: 1 });
  fb.seed("classEnrollments/10_2", { classroomId: 10, studentId: 2 });
  for (const [id, displayName] of [[1, "Tutor"], [2, "Student"], [3, "Stranger"], [4, "Admin"]] as const) {
    fb.seed(`users/${id}`, { id, displayName, role: id === 4 ? "admin" : "user", avatarUrl: null });
  }
  await assert.rejects(listLiveSessions(ctx, stranger, 10), /Join this class/);
  await assert.rejects(startLive(ctx, student, { classId: 10, title: "Test" }), /Only the tutor/);
  const first = await startLive(ctx, tutor, { classId: 10, title: "Algebra" });
  await assert.rejects(startLive(ctx, tutor, { classId: 10, title: "Second" }), /End the current/);
  await assert.rejects(sendLive(ctx, stranger, { classId: 10, sessionId: first.id, body: "Hi" }), /Join this class/);
  await assert.rejects(sendLive(ctx, admin, { classId: 10, sessionId: first.id, body: "Hi" }), /participate/);
  assert.equal(sendSchema.safeParse({ classId: 10, sessionId: first.id, body: "   " }).success, false);
  await sendLive(ctx, tutor, { classId: 10, sessionId: first.id, body: "What is x?" });
  await sendLive(ctx, student, { classId: 10, sessionId: first.id, body: "Can you explain?" });
  await assert.rejects(sendLive(ctx, student, { classId: 10, sessionId: first.id, body: "Again" }), /wait a moment/);
  const page = await listLiveMessages(ctx, student, 10, first.id);
  assert.deepEqual(page.items.map((m) => [m.body, m.isTutor]), [["Can you explain?", false], ["What is x?", true]]);
  await assert.rejects(endLive(ctx, student, { classId: 10, sessionId: first.id }), /Only the tutor/);
  await endLive(ctx, tutor, { classId: 10, sessionId: first.id });
  await assert.rejects(sendLive(ctx, student, { classId: 10, sessionId: first.id, body: "Late" }), /ended/);
  assert.equal((await listLiveMessages(ctx, student, 10, first.id)).items.length, 2);
  assert.ok((await listLiveSessions(ctx, student, 10)).items[0].endedAt);
  const second = await startLive(ctx, tutor, { classId: 10, title: "Geometry" });
  assert.notEqual(first.id, second.id);
  for (let id = 1; id <= 51; id++) fb.seed(`classLiveRooms/10/sessions/${second.id}/messages/${id}`, { id, authorId: 1, body: `Message ${id}`, createdAt: new Date() });
  const latest = await listLiveMessages(ctx, student, 10, second.id);
  assert.equal(latest.items.length, 50);
  assert.equal(latest.nextBefore, 2);
  const older = await listLiveMessages(ctx, student, 10, second.id, latest.nextBefore!);
  assert.deepEqual(older.items.map((m) => m.id), [1]);
  assert.equal(older.nextBefore, null);
  fb.seed("classrooms/11", { id: 11, tutorId: 3 });
  await assert.rejects(listLiveMessages(ctx, student, 11, first.id), /Join this class/);
  fb.docs.delete("classEnrollments/10_2");
  await assert.rejects(listLiveMessages(ctx, student, 10, first.id), /Join this class/);
  await assert.rejects(sendLive(ctx, student, { classId: 10, sessionId: second.id, body: "Removed" }), /Join this class/);
  console.log("live classroom: access, lifecycle, persistence and paging passed");
}
run().catch((e) => { console.error(e); process.exit(1); });
