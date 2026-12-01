import assert from "node:assert/strict";
import { makeCtx, type R2Like } from "../context";
import { adminCourses, adminNews, decideCourse, deleteNews, deleteNewsPicture, newsPictureSlot, newsPictures, saveNews, saveNewsPicture } from "../adminContent";
import { handlePut } from "../storage";
import { makeFakeFirebase } from "./fakeFirestore";

let passed = 0;
const test = async (name: string, fn: () => Promise<void>) => { await fn(); passed++; console.log(`  ok  ${name}`); };
const run = async () => {
  const fb = await makeFakeFirebase();
  const files = new Map<string, ArrayBuffer>();
  const FILES: R2Like = {
    put: async (k, v) => void files.set(k, v as ArrayBuffer),
    head: async (k) => (files.has(k) ? { size: files.get(k)!.byteLength } : null),
    delete: async (k) => void files.delete(k),
    get: async () => null,
  };
  const ctx = makeCtx({ ...fb.env, JWT_SECRET: "s".repeat(32), FILES }, fb.fetchImpl);
  const u = (id: number, name: string, extra: Record<string, unknown> = {}) => fb.seed(`users/${id}`, { id, email: `${name}@x.com`, emailLower: `${name}@x.com`, displayName: name, avatarUrl: null, role: "user", accountType: "worker", suspendedUntil: null, removedAt: null, ...extra });
  u(1, "ada"); u(3, "boss", { role: "admin" });
  const admin = { id: 3 };
  console.log("admin content");

  await test("news: create, edit, publish a draft, list with drafts, delete", async () => {
    const a = await saveNews(ctx, admin, { title: "Welcome", body: "Hello everyone", category: "news", pinned: true, published: false });
    const b = await saveNews(ctx, admin, { title: "Second", body: "More news here", category: "bogus", pinned: false, published: true, imageUrl: "/_api/files/public/news/x.jpg" });
    assert.equal(a.id < b.id, true);
    const before = fb.read(`newsPosts/${a.id}`)!.publishedAt as Date;
    await new Promise((r) => setTimeout(r, 5));
    await saveNews(ctx, admin, { id: a.id, title: "Welcome!", body: "Hello everyone", category: "news", pinned: true, published: true });
    const after = fb.read(`newsPosts/${a.id}`)!;
    assert.equal(after.title, "Welcome!"); assert.ok((after.publishedAt as Date).getTime() > before.getTime());
    await saveNews(ctx, admin, { id: b.id, title: "Second", body: "More news here", category: "news", pinned: false, published: true });
    assert.equal(fb.read(`newsPosts/${b.id}`)!.imageUrl, "/_api/files/public/news/x.jpg"); // left alone when omitted
    await saveNews(ctx, admin, { id: b.id, title: "Second", body: "More news here", category: "news", pinned: false, published: true, imageUrl: "" });
    assert.equal(fb.read(`newsPosts/${b.id}`)!.imageUrl, null);
    await assert.rejects(saveNews(ctx, admin, { id: 99, title: "x", body: "yyyyy", category: "news", pinned: false, published: true }), /not found/);
    const list = await adminNews(ctx);
    assert.deepEqual(list.items.map((i) => i.id), [b.id, a.id]); assert.equal(list.items[1].category, "news");
    await deleteNews(ctx, admin, b.id); await deleteNews(ctx, admin, 999);
    assert.equal((await adminNews(ctx)).items.length, 1);
  });

  await test("news pictures: upload slot, saved only once the file really arrived, deleting clears posts using it", async () => {
    const slot = await newsPictureSlot(ctx, 6);
    assert.match(slot.photoKey, /^news\/[0-9a-f-]{36}\.jpg$/);
    await assert.rejects(saveNewsPicture(ctx, admin, { photoKey: slot.photoKey, name: "Logo" }), /didn't finish/);
    const put = await handlePut(new Request(`https://x.test${slot.presignedUrl}`, { method: "PUT", headers: { "content-type": "image/jpeg" }, body: new Uint8Array([1, 2, 3, 4, 5, 6]) }), ctx);
    assert.equal(put.status, 200);
    const saved = await saveNewsPicture(ctx, admin, { photoKey: slot.photoKey, name: "Logo" });
    assert.equal(saved.url, `/_api/files/public/${slot.photoKey}`);
    assert.equal((await newsPictures(ctx)).items[0].name, "Logo");
    const post = await saveNews(ctx, admin, { title: "With picture", body: "See the picture", category: "news", pinned: false, published: true, imageUrl: saved.url });
    const r = await deleteNewsPicture(ctx, admin, saved.id);
    assert.deepEqual(r, { ok: true, removedFromPosts: 1, purged: true });
    assert.equal(fb.read(`newsPosts/${post.id}`)!.imageUrl, null);
    assert.equal(files.has(`public/${slot.photoKey}`), false);
    assert.equal((await newsPictures(ctx)).items.length, 0);
    await assert.rejects(deleteNewsPicture(ctx, admin, saved.id), /not found/);
  });

  await test("courses: pending first with lessons and questions, approve or reject once, tutor is told", async () => {
    const c = (id: number, status: string) => fb.seed(`courses/${id}`, { id, creatorId: 1, title: `Course ${id}`, description: "d", category: "tech", status, adminNote: null, priceKobo: 50_000, examFeeKobo: 0, certificateFeeKobo: 0, passMarkPercent: 60, createdAt: new Date() });
    c(1, "published"); c(2, "pending"); c(3, "published"); c(4, "pending");
    fb.seed("courseLessons/1", { id: 1, courseId: 2, position: 2, title: "Second", content: "b", videoUrl: null, videoKey: null });
    fb.seed("courseLessons/2", { id: 2, courseId: 2, position: 1, title: "First", content: "a", videoUrl: null, videoKey: "course/v.mp4" });
    fb.seed("courseQuestions/1", { id: 1, courseId: 2, position: 1, question: "Q?", options: ["a", "b"], correctIndex: 1 });
    const list = await adminCourses(ctx);
    assert.deepEqual(list.items.map((i) => i.id), [4, 2, 3, 1]);
    const two = list.items.find((i) => i.id === 2)!;
    assert.deepEqual(two.lessons.map((l) => l.title), ["First", "Second"]);
    assert.match(two.lessons[0].videoPlayUrl!, /files\/get/); assert.equal(two.lessons[1].videoPlayUrl, null);
    assert.deepEqual(two.questions, [{ question: "Q?", options: ["a", "b"], correctIndex: 1 }]); assert.equal(two.creatorName, "ada");
    await decideCourse(ctx, admin, { id: 2, approve: true, note: "" });
    assert.equal(fb.read("courses/2")!.status, "published"); assert.ok(fb.read("courses/2")!.publishedAt);
    await decideCourse(ctx, admin, { id: 4, approve: false, note: "Add a quiz" });
    assert.equal(fb.read("courses/4")!.status, "rejected"); assert.equal(fb.read("courses/4")!.adminNote, "Add a quiz");
    await assert.rejects(decideCourse(ctx, admin, { id: 2, approve: false, note: "again" }), /already reviewed/);
    await assert.rejects(decideCourse(ctx, admin, { id: 99, approve: true, note: "" }), /not found/);
    const notes = [...fb.docs.keys()].filter((k) => k.startsWith("users/1/notifications/")).map((k) => fb.read(k)!.title);
    assert.deepEqual(notes.sort(), ["Your course is live", "Your course needs changes"]);
  });
  console.log(`\n${passed} passed`);
};
run().catch((e) => { console.error("FAILED:", e); process.exit(1); });
