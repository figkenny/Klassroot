import assert from "node:assert/strict";
import { makeCtx } from "../context";
import { createClass, setClassStatus } from "../classes";
import { boardPosts, lessonsIndex } from "../classBoard";
import { listDrafts, saveDraft, deleteDraft, publishDraft } from "../drafts";
import { appendDraftText, docxXmlToText, htmlToDraftText, importFileError, sanitizeDraftText } from "../../helpers/draftRules";
import { makeFakeFirebase } from "./fakeFirestore";

let passed = 0;
const test = async (name: string, fn: () => Promise<void> | void) => { await fn(); passed++; console.log(`  ok  ${name}`); };
const run = async () => {
  console.log("draft text rules");
  await test("pasted HTML keeps headings, bullets and bold but loses scripts and handlers", () => {
    const t = htmlToDraftText('<h2>Algebra</h2><p onclick="x()">Solve <b>x</b> &amp; y</p><ul><li>one</li><li>two</li></ul><script>alert(1)</script><a href="javascript:alert(1)">link</a><img src=x onerror=alert(1)>');
    assert.equal(t, "## Algebra\n\nSolve **x** & y\n\n- one\n- two\n\nlink");
    assert.ok(!/script|onclick|onerror|javascript/i.test(t));
  });
  await test("escaped markup is shown as plain text, tags typed into a draft are removed", () => {
    assert.equal(sanitizeDraftText("hi <script>alert(1)</script><b>there</b>\u0000"), "hi there");
    assert.equal(sanitizeDraftText("if a < b and c > d"), "if a < b and c > d");
    assert.ok(!sanitizeDraftText("a<scr<b>ipt>alert(1)</scr</b>ipt>").includes("<"));
  });
  await test("Word documents become paragraphs", () => {
    assert.equal(docxXmlToText("<w:p><w:r><w:t>Hello &amp; welcome</w:t></w:r></w:p><w:p><w:r><w:t>Next</w:t></w:r></w:p>"), "Hello & welcome\n\nNext");
  });
  await test("imports are checked by type and size with clear messages", () => {
    assert.equal(importFileError({ name: "a.DOCX", size: 100 }), null);
    for (const n of ["a.txt", "a.md", "a.pdf"]) assert.equal(importFileError({ name: n, size: 1 }), null);
    assert.match(importFileError({ name: "a.exe", size: 1 })!, /isn't supported/);
    assert.match(importFileError({ name: "a.doc", size: 1 })!, /\.docx/);
    assert.match(importFileError({ name: "a.pdf", size: 6 * 1024 * 1024 })!, /too large/);
    assert.match(importFileError({ name: "a.txt", size: 0 })!, /empty/);
  });
  await test("imported text is added after what is already written, and cut at the limit", () => {
    assert.deepEqual(appendDraftText("abc", "def"), { text: "abc\n\ndef", truncated: false });
    assert.equal(appendDraftText("", "x".repeat(7000)).truncated, true);
  });

  const fb = await makeFakeFirebase();
  const ctx = makeCtx({ ...fb.env, JWT_SECRET: "s".repeat(32) }, fb.fetchImpl);
  const u = (id: number, name: string, extra: Record<string, unknown> = {}) => fb.seed(`users/${id}`, { id, email: `${name}@x.com`, emailLower: `${name}@x.com`, displayName: name, avatarUrl: null, role: "user", accountType: "worker", suspendedUntil: null, removedAt: null, ...extra });
  u(1, "student"); u(2, "tutor"); u(3, "unverified"); u(4, "boss", { role: "admin" }); u(5, "othertutor");
  fb.seed("tutorApplications/2", { id: 1, userId: 2, status: "approved", grandfathered: true, trainingPassedAt: null, feePaidAt: null });
  fb.seed("tutorApplications/3", { id: 2, userId: 3, status: "pending", grandfathered: false, trainingPassedAt: null, feePaidAt: null });
  fb.seed("tutorApplications/5", { id: 3, userId: 5, status: "approved", grandfathered: true, trainingPassedAt: null, feePaidAt: null });
  const mk = (id: number, name: string, role = "user") => ({ id, displayName: name, email: `${name}@x.com`, role });
  const student = mk(1, "student"), tutor = mk(2, "tutor"), unverified = mk(3, "unverified"), admin = mk(4, "boss", "admin"), other = mk(5, "othertutor");
  const future = new Date(Date.now() + 86_400_000).toISOString();
  const cid = (await createClass(ctx, tutor, { title: "WAEC Maths", description: "d".repeat(30), level: "secondary", subject: "General Mathematics", priceKobo: 100_000, startsAt: future, durationMinutes: 60 })).id;
  let draftId = 0;

  console.log("drafts");
  await test("only the verified tutor of the classroom can use drafts", async () => {
    for (const who of [student, unverified, admin, other]) {
      await assert.rejects(listDrafts(ctx, who, cid), /only for/);
      await assert.rejects(saveDraft(ctx, who, { classId: cid, title: "x", kind: "lesson", content: "x" }), /only for/);
    }
  });
  await test("create, autosave, list", async () => {
    const d = await saveDraft(ctx, tutor, { classId: cid, title: "Quadratics", kind: "lesson", content: "## Intro <b>x</b>" });
    draftId = d.id;
    assert.equal(d.status, "draft");
    assert.equal(d.content, "## Intro x");
    const d2 = await saveDraft(ctx, tutor, { classId: cid, draftId, title: "Quadratics 2", kind: "test", content: "More text" });
    assert.equal(d2.id, draftId);
    const l = (await listDrafts(ctx, tutor, cid)).drafts;
    assert.equal(l.length, 1);
    assert.equal(l[0].title, "Quadratics 2");
    assert.equal(l[0].kind, "test");
    await assert.rejects(saveDraft(ctx, tutor, { classId: cid, title: "x", kind: "quiz", content: "x" }), /Choose/);
  });
  await test("drafts are private: other tutors, students and admins can't read, change, delete or post them", async () => {
    for (const who of [student, unverified, admin, other]) {
      await assert.rejects(saveDraft(ctx, who, { classId: cid, draftId, title: "hack", kind: "lesson", content: "x" }), /only for/);
      await assert.rejects(deleteDraft(ctx, who, draftId), /Draft not found|only for/);
      await assert.rejects(publishDraft(ctx, who, draftId), /Draft not found|only for/);
    }
    assert.equal((await listDrafts(ctx, tutor, cid)).drafts[0].title, "Quadratics 2");
  });
  await test("drafts never show on the classroom board until published", async () => {
    assert.equal((await boardPosts(ctx, tutor, cid)).posts.length, 0);
  });
  await test("publishing posts a real item, tells the class, and removes the draft", async () => {
    await saveDraft(ctx, tutor, { classId: cid, draftId, title: "Quadratics", kind: "homework", content: "Do exercise 4" });
    const { postId } = await publishDraft(ctx, tutor, draftId);
    const items = (await lessonsIndex(ctx, tutor, cid)).items;
    assert.equal(items.find((i) => i.id === postId)!.kind, "homework");
    assert.equal((await listDrafts(ctx, tutor, cid)).drafts.length, 0);
    await assert.rejects(publishDraft(ctx, tutor, draftId), /Draft not found/);
  });
  await test("a draft needs a title and text before it can be posted; delete works", async () => {
    const d = await saveDraft(ctx, tutor, { classId: cid, title: "", kind: "lesson", content: "text" });
    await assert.rejects(publishDraft(ctx, tutor, d.id), /title/);
    await deleteDraft(ctx, tutor, d.id);
    assert.equal((await listDrafts(ctx, tutor, cid)).drafts.length, 0);
  });
  console.log(`${passed} passed`);
};
run().catch((e) => { console.error(e); process.exit(1); });
