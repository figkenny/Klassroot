// The class discussion board and learning flow: posts (lessons, classwork, tests, homework), comments, auto-marked exams, private files.
// A post document carries its own attachments[] and assessment (questions with correct answers: only ever sent to tutors/admins).
import { cleanDiagram } from "../helpers/aiParse";
import { CLASS_FILE_TYPES, CLASS_PDF_MAX_BYTES, MAX_POST_ATTACHMENTS, classFileMime, type ClassFileType } from "../helpers/classroomRules";
import { GENERAL_TOPIC, LESSON_LABEL, SUBMIT_GRACE_SECONDS, asLessonKind, canHaveAssessment, lessonTitle, lockReasonFor, markAttempt, percentOf, type OrderPost } from "../helpers/classroomLessons";
import { stripLessonMarkup } from "../helpers/lessonFormat";
import { publicName } from "../helpers/publicName";
import { pdfBytesMatch } from "../helpers/studyRules";
import { HttpError } from "../helpers/HttpError";
import type { BoardAuthor } from "../endpoints/class/posts_GET.schema";
import type { AssessmentSummary } from "../endpoints/class/lessons_GET.schema";
import type { ExamReviewItem } from "../endpoints/class/assessment_GET.schema";
import { getUsers } from "./aliases";
import { auditWrite } from "./audit";
import { classPath, type ClassDoc } from "./classes";
import { C } from "./collections";
import type { Ctx } from "./context";
import { nextNumericId } from "./counters";
import { assertVideoUploaded } from "./courses";
import { notify, notificationWrite } from "./notify";
import { channels, publish } from "./realtime";
import { getInfo, readAll, readBytes, signedPrivateUrl, uploadSlot } from "./storage";
import { requireApprovedTutor } from "./tutorTraining";

type Actor = { id: number; role: string; displayName?: string; email?: string };
type Question = { id: number; position: number; question: string; options: string[]; correctIndex: number; marks: number; note: string; explanation: string };
type Attachment = { id: number; kind: "pdf" | "video"; storageKey: string; fileName: string; sizeBytes: number };
type PostDoc = {
  id: number; classroomId: number; authorId: number; body: string; kind: string; title: string | null; subject: string | null; topic: string | null; diagram: unknown; createdAt: Date;
  attachments: Attachment[]; attachmentIds: number[]; assessment: { id: number; timeLimitMinutes: number | null; questions: Question[] } | null; commentCount: number; recentCommenterIds: number[];
};
type CommentDoc = { id: number; postId: number; classroomId: number; authorId: number; body: string; createdAt: Date };
type AttemptDoc = { id: number; assessmentId: number; postId: number; classroomId: number; studentId: number; startedAt: Date; submittedAt: Date | null; score: number | null; total: number | null; answers: Record<string, number> };
const postPath = (id: number) => `${C.classroomPosts}/${id}`;
const attemptPath = (assessmentId: number, studentId: number) => `${C.classroomAttempts}/${assessmentId}_${studentId}`;

// Who may see and take part in a classroom: its tutor, students who paid, and admins (view and moderate).
export async function getClassAccess(ctx: Ctx, classId: number, userId: number, role: string) {
  const cls = (await ctx.fs.get<ClassDoc>(classPath(classId)))?.data;
  if (!cls) throw new HttpError(404, "Class not found");
  const isTutor = cls.tutorId === userId;
  const isAdmin = role === "admin";
  const isEnrolled = !isTutor && !!(await ctx.fs.get(`${C.classEnrollments}/${classId}_${userId}`));
  return { cls, isTutor, isAdmin, isEnrolled, canView: isTutor || isAdmin || isEnrolled, canComment: isTutor || isEnrolled };
}
const getPost = async (ctx: Ctx, id: number) => {
  const p = (await ctx.fs.get<PostDoc>(postPath(id)))?.data;
  if (!p) throw new HttpError(404, "Post not found");
  return p;
};
const authorOf = (users: Map<number, { displayName: string; avatarUrl: string | null; role: string }>, tutorId: number, viewerRole: string) => (id: number): BoardAuthor => {
  const u = users.get(id);
  const hide = !!u && u.role === "admin" && viewerRole !== "admin";
  return { id, name: u ? publicName(u, viewerRole) : "Member", avatarUrl: hide ? null : u?.avatarUrl ?? null, isTutor: id === tutorId, isKlassroot: !!u && u.role === "admin" };
};

// ---- the learning order: lesson, then classwork, then test, then homework (only computer-based exams are ever locked) ----
const hasQuestions = (p: PostDoc) => !!p.assessment && p.assessment.questions.length > 0;
async function loadLockReasons(ctx: Ctx, classroomId: number, studentId: number, classSubject: string, posts?: PostDoc[]): Promise<Map<number, string>> {
  const all = posts ?? (await ctx.fs.query<PostDoc>(C.classroomPosts, { where: [["classroomId", "==", classroomId]], limit: 1000 })).map((d) => d.data);
  const out = new Map<number, string>();
  if (!all.length) return out;
  const [reads, attempts] = await Promise.all([
    ctx.fs.query<{ postId: number }>(C.classroomPostReads, { where: [["classroomId", "==", classroomId], ["studentId", "==", studentId]], limit: 1000 }),
    ctx.fs.query<AttemptDoc>(C.classroomAttempts, { where: [["classroomId", "==", classroomId], ["studentId", "==", studentId]], limit: 1000 }),
  ]);
  const readPosts = new Set(reads.map((r) => r.data.postId));
  const submitted = new Set(attempts.filter((a) => a.data.submittedAt).map((a) => a.data.postId));
  const done = new Set<number>();
  for (const p of all) if (hasQuestions(p) ? submitted.has(p.id) : readPosts.has(p.id)) done.add(p.id);
  const order: OrderPost[] = all.map((p) => ({ id: p.id, kind: p.kind, subject: p.subject?.trim() || classSubject, topic: p.topic?.trim() || GENERAL_TOPIC, title: lessonTitle(p.title, p.body) }));
  for (const p of order) {
    const post = all.find((x) => x.id === p.id)!;
    if (!hasQuestions(post)) continue;
    const why = lockReasonFor(p, order, done);
    if (why) out.set(p.id, why);
  }
  return out;
}
async function markPostRead(ctx: Ctx, post: PostDoc, studentId: number) {
  const path = `${C.classroomPostReads}/${post.id}_${studentId}`;
  if (!(await ctx.fs.get(path))) await ctx.fs.commit([{ type: "set", path, data: { postId: post.id, classroomId: post.classroomId, studentId, createdAt: new Date() } }]);
}

// ---- reading the board ----
export async function boardPosts(ctx: Ctx, actor: Actor, classId: number) {
  const a = await getClassAccess(ctx, classId, actor.id, actor.role);
  if (!a.canView) throw new HttpError(403, "Join this class to see its discussion.");
  const posts = (await ctx.fs.query<PostDoc>(C.classroomPosts, { where: [["classroomId", "==", a.cls.id]], orderBy: [["id", "desc"]], limit: 30 })).map((d) => d.data);
  const comments = posts.length ? (await ctx.fs.query<CommentDoc>(C.classroomComments, { where: [["postId", "in", posts.map((p) => p.id)]], orderBy: [["id", "asc"]], limit: 1000 })).map((d) => d.data) : [];
  const users = await getUsers(ctx, [a.cls.tutorId, ...posts.map((p) => p.authorId), ...comments.map((c) => c.authorId)]);
  const author = authorOf(users, a.cls.tutorId, actor.role);
  const mod = a.isTutor || a.isAdmin;
  return {
    classTitle: a.cls.title, tutorName: author(a.cls.tutorId).name, byKlassroot: author(a.cls.tutorId).isKlassroot, startsAt: a.cls.startsAt.toISOString(), durationMinutes: a.cls.durationMinutes, joinLink: a.cls.joinLink,
    canPost: a.isTutor, canComment: a.canComment, enrolledCount: a.cls.enrolledCount ?? 0,
    posts: posts.map((p) => ({ id: p.id, body: p.body, createdAt: p.createdAt.toISOString(), author: author(p.authorId), canDelete: mod, comments: comments.filter((c) => c.postId === p.id).map((c) => ({ id: c.id, body: c.body, createdAt: c.createdAt.toISOString(), author: author(c.authorId), canDelete: mod || c.authorId === actor.id })) })),
  };
}

const summaryOf = (p: PostDoc, mod: boolean, mine: AttemptDoc | undefined, submissions: number, lockedReason?: string): AssessmentSummary | null => {
  if (!p.assessment || p.assessment.questions.length === 0) return null;
  const qs = p.assessment.questions;
  const base: AssessmentSummary = { questionCount: qs.length, totalMarks: qs.reduce((s, q) => s + q.marks, 0), timeLimitMinutes: p.assessment.timeLimitMinutes };
  if (mod) return { ...base, submissions };
  if (!mine) return { ...base, myStatus: "not_started", lockedReason };
  if (!mine.submittedAt) return { ...base, myStatus: "in_progress" };
  return { ...base, myStatus: "submitted", myScore: mine.score ?? 0, myTotal: mine.total ?? base.totalMarks };
};

// The classroom as a navigable index: every post with kind, subject, topic and date, but no comments and no exam questions.
export async function lessonsIndex(ctx: Ctx, actor: Actor, classId: number) {
  const a = await getClassAccess(ctx, classId, actor.id, actor.role);
  if (!a.canView) throw new HttpError(403, "Join this class to see its lessons.");
  const cls = a.cls;
  const posts = (await ctx.fs.query<PostDoc>(C.classroomPosts, { where: [["classroomId", "==", cls.id]], orderBy: [["id", "desc"]], limit: 500 })).map((d) => d.data);
  const mod = a.isTutor || a.isAdmin;
  const [attempts, locks] = await Promise.all([
    ctx.fs.query<AttemptDoc>(C.classroomAttempts, { where: [["classroomId", "==", cls.id], ...(mod ? [] : ([["studentId", "==", actor.id]] as [string, "==", unknown][]))], limit: 5000 }),
    !mod && a.isEnrolled ? loadLockReasons(ctx, cls.id, actor.id, cls.subject, posts) : Promise.resolve(new Map<number, string>()),
  ]);
  const users = await getUsers(ctx, [cls.tutorId, ...posts.flatMap((p) => [p.authorId, ...(p.recentCommenterIds ?? [])])]);
  const nameOf = (id: number) => { const u = users.get(id); return u ? publicName(u, actor.role) : "Member"; };
  return {
    classTitle: cls.title, classSubject: cls.subject, tutorName: users.get(cls.tutorId) ? publicName(users.get(cls.tutorId)!, actor.role) : "Tutor", byKlassroot: users.get(cls.tutorId)?.role === "admin",
    startsAt: cls.startsAt.toISOString(), durationMinutes: cls.durationMinutes, joinLink: cls.joinLink, canPost: a.isTutor, canComment: a.canComment, isTutor: a.isTutor, enrolledCount: cls.enrolledCount ?? 0,
    items: posts.map((p) => {
      const mine = attempts.find((x) => x.data.postId === p.id && x.data.studentId === actor.id)?.data;
      const subs = attempts.filter((x) => x.data.postId === p.id && x.data.submittedAt).length;
      return { id: p.id, kind: asLessonKind(p.kind), title: lessonTitle(p.title, p.body), subject: p.subject?.trim() || cls.subject, topic: p.topic?.trim() || GENERAL_TOPIC, createdAt: p.createdAt.toISOString(), snippet: stripLessonMarkup(p.body).replace(/\s+/g, " ").trim().slice(0, 140), commentCount: p.commentCount ?? 0, authorName: nameOf(p.authorId), commenters: (p.recentCommenterIds ?? []).slice(0, 3).map(nameOf), assessment: summaryOf(p, mod, mine, subs, locks.get(p.id)) };
    }),
  };
}

// One post in full: its text, comments and a summary of its exam (never the questions or answers).
export async function lessonDetail(ctx: Ctx, actor: Actor, postId: number) {
  const p = await getPost(ctx, postId);
  const a = await getClassAccess(ctx, p.classroomId, actor.id, actor.role);
  if (!a.canView) throw new HttpError(403, "Join this class to see its lessons.");
  const comments = (await ctx.fs.query<CommentDoc>(C.classroomComments, { where: [["postId", "==", p.id]], orderBy: [["id", "asc"]], limit: 500 })).map((d) => d.data);
  const users = await getUsers(ctx, [a.cls.tutorId, p.authorId, ...comments.map((c) => c.authorId)]);
  const author = authorOf(users, a.cls.tutorId, actor.role);
  const mod = a.isTutor || a.isAdmin;
  if (!mod && a.isEnrolled) await markPostRead(ctx, p, actor.id);
  const lockedReason = !mod && a.isEnrolled ? (await loadLockReasons(ctx, a.cls.id, actor.id, a.cls.subject)).get(p.id) : undefined;
  let assessment: AssessmentSummary | null = null;
  if (p.assessment && p.assessment.questions.length > 0) {
    const attempts = await ctx.fs.query<AttemptDoc>(C.classroomAttempts, { where: [["assessmentId", "==", p.assessment.id], ...(mod ? [] : ([["studentId", "==", actor.id]] as [string, "==", unknown][]))], limit: 5000 });
    assessment = summaryOf(p, mod, attempts[0]?.data, attempts.filter((x) => x.data.submittedAt).length, lockedReason);
  }
  return {
    attachments: (p.attachments ?? []).map((f) => ({ id: f.id, kind: f.kind === "pdf" ? ("pdf" as const) : ("video" as const), fileName: f.fileName, sizeBytes: f.sizeBytes })),
    diagram: cleanDiagram(p.diagram, { rich: true }), id: p.id, classId: p.classroomId, kind: asLessonKind(p.kind), title: lessonTitle(p.title, p.body), subject: p.subject?.trim() || a.cls.subject, topic: p.topic?.trim() || GENERAL_TOPIC,
    body: p.body, createdAt: p.createdAt.toISOString(), author: author(p.authorId), canDelete: mod, canComment: a.canComment, isTutor: a.isTutor, assessment,
    comments: comments.map((c) => ({ id: c.id, body: c.body, createdAt: c.createdAt.toISOString(), author: author(c.authorId), canDelete: mod || c.authorId === actor.id })),
  };
}

// ---- files ----
export async function classFileSlot(ctx: Ctx, actor: Actor, input: { classId: number; fileType: ClassFileType; sizeBytes: number }) {
  const a = await getClassAccess(ctx, input.classId, actor.id, actor.role);
  if (!a.isTutor) throw new HttpError(403, "Only the tutor can attach files to this classroom.");
  await requireApprovedTutor(ctx, actor.id);
  if (input.fileType === "pdf" && input.sizeBytes > CLASS_PDF_MAX_BYTES) throw new HttpError(400, "A PDF must be 10 MB or smaller.");
  const fileKey = `class-file/${a.cls.id}/${actor.id}/${crypto.randomUUID()}.${input.fileType}`;
  const res = await uploadSlot(ctx, { visibility: "private", filename: fileKey, contentType: classFileMime(input.fileType), sizeBytes: input.sizeBytes });
  if (!res.ok) throw new HttpError(500, "Could not start the upload. Please try again.");
  return { presignedUrl: res.presignedUrl, headers: res.headers, fileKey };
}
async function assertClassFileUploaded(ctx: Ctx, key: string, type: ClassFileType) {
  if (type !== "pdf") return assertVideoUploaded(ctx, key);
  const info = await getInfo(ctx, { visibility: "private", filename: key });
  if (!info.exists) throw new HttpError(400, "A PDF didn't finish uploading. Please upload it again.");
  if (info.sizeBytes > CLASS_PDF_MAX_BYTES) throw new HttpError(400, "A PDF is too large (10 MB maximum).");
  const bytes = await readBytes(ctx, { visibility: "private", filename: key }, 8);
  if (bytes && !pdfBytesMatch(bytes)) throw new HttpError(400, "One of the files isn't a valid PDF.");
}
type FileIn = { fileKey: string; fileName: string; sizeBytes: number };
async function checkedFiles(ctx: Ctx, classId: number, actorId: number, files: FileIn[]) {
  const out: Omit<Attachment, "id">[] = [];
  for (const f of files) {
    const type = f.fileKey.split(".").pop() as ClassFileType;
    if (!CLASS_FILE_TYPES.includes(type) || !f.fileKey.startsWith(`class-file/${classId}/${actorId}/`)) throw new HttpError(400, "One of the attached files isn't valid. Please upload it again.");
    await assertClassFileUploaded(ctx, f.fileKey, type);
    out.push({ kind: type === "pdf" ? "pdf" : "video", storageKey: f.fileKey, fileName: f.fileName, sizeBytes: f.sizeBytes });
  }
  return out;
}
const toBase64 = (b: Uint8Array) => { let s = ""; for (let i = 0; i < b.length; i += 0x8000) s += String.fromCharCode(...b.subarray(i, i + 0x8000)); return btoa(s); };

// Only the tutor, admins and paying students can open a file, and only through a short-lived view.
export async function attachmentAccess(ctx: Ctx, actor: Actor & { displayName: string; email: string }, attachmentId: number) {
  const post = (await ctx.fs.query<PostDoc>(C.classroomPosts, { where: [["attachmentIds", "array-contains", attachmentId]], limit: 1 }))[0]?.data;
  const f = post?.attachments.find((x) => x.id === attachmentId);
  if (!post || !f) throw new HttpError(404, "File not found");
  const a = await getClassAccess(ctx, post.classroomId, actor.id, actor.role);
  if (!a.canView) throw new HttpError(403, "Join this class to open its files.");
  const watermark = `${actor.displayName} · ${actor.email}`.slice(0, 80);
  const canDownload = a.isTutor || a.isAdmin;
  if (f.kind === "pdf") {
    const bytes = await readAll(ctx, { visibility: "private", filename: f.storageKey });
    if (!bytes) throw new HttpError(500, "Could not open this file. Please try again.");
    return { kind: "pdf" as const, fileName: f.fileName, pdfBase64: toBase64(bytes), watermark, canDownload };
  }
  return { kind: "video" as const, fileName: f.fileName, url: await signedPrivateUrl(ctx, f.storageKey, 600), watermark, canDownload };
}

// ---- writing ----
type QuestionIn = { question: string; options: string[]; correctIndex: number; marks?: number; note?: string; explanation?: string };
const newQuestions = async (tx: Parameters<Parameters<Ctx["fs"]["transaction"]>[0]>[0], qs: QuestionIn[]): Promise<Question[]> => {
  const out: Question[] = [];
  for (const [i, q] of qs.entries()) out.push({ id: await nextNumericId(tx, "classroomQuestions"), position: i + 1, question: q.question, options: q.options, correctIndex: q.correctIndex, marks: q.marks ?? 1, note: q.note ?? "", explanation: q.explanation ?? "" });
  return out;
};

export async function createPost(ctx: Ctx, actor: Actor, input: { classId: number; body: string; kind?: string; title?: string; subject?: string; topic?: string; attachments?: FileIn[]; diagram?: unknown; assessment?: { timeLimitMinutes?: number | null; questions: QuestionIn[] } }) {
  const a = await getClassAccess(ctx, input.classId, actor.id, actor.role);
  if (!a.isTutor) throw new HttpError(403, "Only the tutor can post in this classroom.");
  const kind = input.kind ?? "other";
  if (input.assessment && !canHaveAssessment(kind)) throw new HttpError(400, "Only classwork, tests and homework can have questions.");
  const diagram = input.diagram ? cleanDiagram(input.diagram, { rich: actor.role === "admin" }) : null; // colours and extra shapes: the admin's children's drawings only
  const files = await checkedFiles(ctx, a.cls.id, actor.id, input.attachments ?? []);
  const recent = await ctx.fs.aggregate(C.classroomPosts, { where: [["authorId", "==", actor.id], ["createdAt", ">", new Date(Date.now() - 60_000)]] }, [{ alias: "n", count: true }]);
  if (recent.n >= 5) throw new HttpError(429, "You're posting too quickly. Please wait a minute.");
  const id = await ctx.fs.transaction(async (tx) => {
    const pid = await nextNumericId(tx, "classroomPosts");
    const attachments: Attachment[] = [];
    for (const f of files) attachments.push({ id: await nextNumericId(tx, "classroomAttachments"), ...f });
    const assessment = input.assessment ? { id: await nextNumericId(tx, "classroomAssessments"), timeLimitMinutes: input.assessment.timeLimitMinutes ?? null, questions: await newQuestions(tx, input.assessment.questions) } : null;
    // a class teaches one subject only: posts are filed under the class's own subject
    tx.write({ type: "set", path: postPath(pid), mustNotExist: true, data: { id: pid, classroomId: a.cls.id, authorId: actor.id, body: input.body, kind, title: input.title || null, subject: a.cls.subject || input.subject || null, topic: input.topic || null, diagram, attachments, attachmentIds: attachments.map((x) => x.id), assessment, commentCount: 0, recentCommenterIds: [], createdAt: new Date() } satisfies PostDoc });
    return pid;
  });
  const label = input.assessment ? `${LESSON_LABEL[kind as keyof typeof LESSON_LABEL] ?? "Post"} (computer-based)` : LESSON_LABEL[kind as keyof typeof LESSON_LABEL] ?? "post";
  const students = await ctx.fs.query<{ studentId: number }>(C.classEnrollments, { where: [["classroomId", "==", a.cls.id]], limit: 1000 });
  const preview = input.title || stripLessonMarkup(input.body).replace(/\s+/g, " ").trim();
  for (let i = 0; i < students.length; i += 400) {
    await ctx.fs.commit(students.slice(i, i + 400).map((s) => notificationWrite(s.data.studentId, { type: "class_post", title: `New ${label.toLowerCase()} in ${a.cls.title}`.slice(0, 100), body: preview.length > 100 ? preview.slice(0, 100) + "…" : preview, link: "/dashboard" })));
  }
  await publish(ctx, channels.classroom(a.cls.id), { kind: "board" });
  return { id };
}

// The tutor can change their own posts. Once a student has started an exam its questions are locked.
export async function updatePost(ctx: Ctx, actor: Actor, input: { postId: number; title?: string; topic?: string; body?: string; keepAttachmentIds?: number[]; newAttachments?: FileIn[]; assessment?: { timeLimitMinutes?: number | null; questions: QuestionIn[] }; removeAssessment?: boolean }) {
  const post = await getPost(ctx, input.postId);
  const a = await getClassAccess(ctx, post.classroomId, actor.id, actor.role);
  if (!a.isTutor) throw new HttpError(403, "Only the tutor can edit posts in this classroom.");
  if (input.assessment && !canHaveAssessment(post.kind)) throw new HttpError(400, "Only classwork, tests and homework can have questions.");
  const added = await checkedFiles(ctx, a.cls.id, actor.id, input.newAttachments ?? []);
  const wantsExamChange = !!input.assessment || !!input.removeAssessment;
  await ctx.fs.transaction(async (tx) => {
    const cur = (await tx.get<PostDoc>(postPath(post.id)))!.data;
    if (cur.assessment && wantsExamChange && (await tx.query(C.classroomAttempts, { where: [["assessmentId", "==", cur.assessment.id]], limit: 1 })).length) {
      throw new HttpError(409, "A student has already started this exam, so its questions can't be changed. You can still edit the instructions, topic and files, or let a student retake it from the results list.");
    }
    const patch: Record<string, unknown> = {};
    if (input.title !== undefined) patch.title = input.title;
    if (input.topic !== undefined) patch.topic = input.topic || null;
    if (input.body !== undefined) patch.body = input.body;
    let attachments = cur.attachments ?? [];
    if (input.keepAttachmentIds !== undefined) attachments = attachments.filter((f) => input.keepAttachmentIds!.includes(f.id));
    if (added.length) {
      if (attachments.length + added.length > MAX_POST_ATTACHMENTS) throw new HttpError(400, "You can attach up to 4 files to one post");
      for (const f of added) attachments = [...attachments, { id: await nextNumericId(tx, "classroomAttachments"), ...f }];
    }
    patch.attachments = attachments;
    patch.attachmentIds = attachments.map((f) => f.id);
    if (input.removeAssessment && cur.assessment) patch.assessment = null;
    else if (input.assessment) patch.assessment = { id: cur.assessment?.id ?? (await nextNumericId(tx, "classroomAssessments")), timeLimitMinutes: input.assessment.timeLimitMinutes ?? null, questions: await newQuestions(tx, input.assessment.questions) };
    tx.write({ type: "update", path: postPath(post.id), data: patch });
  });
  await publish(ctx, channels.classroom(a.cls.id), { kind: "board" });
  return { ok: true as const };
}

// The tutor and every student who joined can comment, and read each other's comments.
export async function createComment(ctx: Ctx, actor: Actor, input: { postId: number; body: string }) {
  const post = await getPost(ctx, input.postId);
  const a = await getClassAccess(ctx, post.classroomId, actor.id, actor.role);
  if (!a.canComment) throw new HttpError(403, "Join this class to comment.");
  const recent = await ctx.fs.aggregate(C.classroomComments, { where: [["authorId", "==", actor.id], ["createdAt", ">", new Date(Date.now() - 60_000)]] }, [{ alias: "n", count: true }]);
  if (recent.n >= 10) throw new HttpError(429, "You're commenting too quickly. Please wait a minute.");
  const id = await ctx.fs.transaction(async (tx) => {
    const cur = (await tx.get<PostDoc>(postPath(post.id)))!.data;
    const cid = await nextNumericId(tx, "classroomComments");
    tx.write({ type: "set", path: `${C.classroomComments}/${cid}`, mustNotExist: true, data: { id: cid, postId: post.id, classroomId: post.classroomId, authorId: actor.id, body: input.body, createdAt: new Date() } satisfies CommentDoc });
    tx.write({ type: "update", path: postPath(post.id), data: { commentCount: (cur.commentCount ?? 0) + 1, recentCommenterIds: [actor.id, ...(cur.recentCommenterIds ?? []).filter((x) => x !== actor.id)].slice(0, 3) } });
    return cid;
  });
  await publish(ctx, channels.classroom(post.classroomId), { kind: "board" });
  return { id };
}

// Tutors and admins can delete any post or comment in the class; students can delete their own comments.
export async function deleteBoardItem(ctx: Ctx, actor: Actor, input: { postId?: number; commentId?: number }) {
  let classId: number;
  if (input.postId) {
    const post = await getPost(ctx, input.postId);
    const a = await getClassAccess(ctx, post.classroomId, actor.id, actor.role);
    if (!(a.isTutor || a.isAdmin)) throw new HttpError(403, "Only the tutor can delete posts.");
    await ctx.fs.transaction(async (tx) => {
      for (const c of await tx.query(C.classroomComments, { where: [["postId", "==", post.id]], limit: 400 })) tx.write({ type: "delete", path: c.path });
      if (post.assessment) for (const at of await tx.query(C.classroomAttempts, { where: [["assessmentId", "==", post.assessment.id]], limit: 100 })) tx.write({ type: "delete", path: at.path });
      tx.write({ type: "delete", path: postPath(post.id) });
      if (a.isAdmin && !a.isTutor) tx.write(auditWrite({ actorId: actor.id, action: "classroom.post_deleted", targetType: "classroom", targetId: post.classroomId, detail: "" }));
    });
    classId = post.classroomId;
  } else if (input.commentId) {
    const c = (await ctx.fs.get<CommentDoc>(`${C.classroomComments}/${input.commentId}`))?.data;
    if (!c) throw new HttpError(404, "Comment not found");
    const a = await getClassAccess(ctx, c.classroomId, actor.id, actor.role);
    if (!(a.isTutor || a.isAdmin || c.authorId === actor.id)) throw new HttpError(403, "You can only delete your own comments.");
    await ctx.fs.transaction(async (tx) => {
      tx.write({ type: "delete", path: `${C.classroomComments}/${c.id}` });
      const rest = (await tx.query<CommentDoc>(C.classroomComments, { where: [["postId", "==", c.postId]], orderBy: [["id", "desc"]], limit: 100 })).filter((x) => x.data.id !== c.id);
      const cur = await tx.get<PostDoc>(postPath(c.postId));
      if (cur) tx.write({ type: "update", path: cur.path, data: { commentCount: Math.max(0, (cur.data.commentCount ?? 1) - 1), recentCommenterIds: Array.from(new Set(rest.map((x) => x.data.authorId))).slice(0, 3) } });
      if (a.isAdmin && !a.isTutor && c.authorId !== actor.id) tx.write(auditWrite({ actorId: actor.id, action: "classroom.comment_deleted", targetType: "classroom", targetId: c.classroomId, detail: "" }));
    });
    classId = c.classroomId;
  } else throw new HttpError(400, "Choose a post or a comment");
  await publish(ctx, channels.classroom(classId), { kind: "board" });
  return { ok: true as const };
}

// ---- exams ----
async function loadAssessment(ctx: Ctx, postId: number, actor: Actor) {
  const post = await getPost(ctx, postId);
  const access = await getClassAccess(ctx, post.classroomId, actor.id, actor.role);
  if (!access.canView) throw new HttpError(403, "Join this class to see this.");
  if (!post.assessment) throw new HttpError(404, "This post has no questions.");
  return { post, access, assessment: post.assessment, questions: [...post.assessment.questions].sort((x, y) => x.position - y.position), mod: access.isTutor || access.isAdmin };
}
const deadlineOf = (startedAt: Date, limit: number | null, graceSeconds = 0) => (limit ? new Date(startedAt.getTime() + limit * 60_000 + graceSeconds * 1000) : null);
const isPastDeadline = (startedAt: Date, limit: number | null) => { const d = deadlineOf(startedAt, limit, SUBMIT_GRACE_SECONDS); return !!d && Date.now() > d.getTime(); };

export async function assessmentView(ctx: Ctx, actor: Actor, postId: number) {
  const { post, access, assessment, questions, mod } = await loadAssessment(ctx, postId, actor);
  const totalMarks = questions.reduce((s, q) => s + q.marks, 0);
  const base = { postId: post.id, title: lessonTitle(post.title, post.body), kind: post.kind, timeLimitMinutes: assessment.timeLimitMinutes, questionCount: questions.length, totalMarks };
  if (mod) {
    const rows = (await ctx.fs.query<AttemptDoc>(C.classroomAttempts, { where: [["assessmentId", "==", assessment.id]], orderBy: [["id", "asc"]], limit: 500 })).map((d) => d.data);
    const users = await getUsers(ctx, rows.map((r) => r.studentId));
    return { ...base, role: "tutor" as const, status: "not_started" as const, secondsLeft: null,
      guide: questions.map((q) => ({ id: q.id, position: q.position, question: q.question, options: q.options, correctIndex: q.correctIndex, marks: q.marks, note: q.note, explanation: q.explanation })),
      attempts: rows.map((r) => ({ attemptId: r.id, studentId: r.studentId, studentName: users.get(r.studentId) ? publicName(users.get(r.studentId)!, actor.role) : "Member", status: r.submittedAt ? ("submitted" as const) : ("in_progress" as const), score: r.submittedAt ? r.score : null, total: r.submittedAt ? r.total : null, percent: r.submittedAt ? percentOf(r.score ?? 0, r.total ?? totalMarks) : null, submittedAt: r.submittedAt ? r.submittedAt.toISOString() : null })) };
  }
  const path = attemptPath(assessment.id, actor.id);
  let attempt = (await ctx.fs.get<AttemptDoc>(path))?.data;
  // The time ran out while the student was away: close it with no answers, so it can't be finished later.
  if (attempt && !attempt.submittedAt && isPastDeadline(attempt.startedAt, assessment.timeLimitMinutes)) {
    attempt = await ctx.fs.transaction(async (tx) => {
      const cur = (await tx.get<AttemptDoc>(path))!.data;
      if (cur.submittedAt) return cur;
      const closed = { ...cur, submittedAt: new Date(), score: 0, total: totalMarks, answers: {} };
      tx.write({ type: "update", path, data: { submittedAt: closed.submittedAt, score: 0, total: totalMarks, answers: {} } });
      return closed;
    });
  }
  if (!attempt) {
    const lockedReason = access.isEnrolled ? (await loadLockReasons(ctx, post.classroomId, actor.id, access.cls.subject)).get(post.id) : undefined;
    return { ...base, role: "student" as const, status: "not_started" as const, secondsLeft: null, lockedReason };
  }
  if (!attempt.submittedAt) {
    const dl = deadlineOf(attempt.startedAt, assessment.timeLimitMinutes);
    return { ...base, role: "student" as const, status: "in_progress" as const, secondsLeft: dl ? Math.max(0, Math.round((dl.getTime() - Date.now()) / 1000)) : null, questions: questions.map((q) => ({ id: q.id, question: q.question, options: q.options, marks: q.marks })) };
  }
  const marked = markAttempt(questions.map((q) => ({ id: q.id, correctIndex: q.correctIndex, marks: q.marks })), attempt.answers ?? {});
  const items: ExamReviewItem[] = questions.map((q, i) => ({ id: q.id, question: q.question, options: q.options, marks: q.marks, chosen: marked.items[i].chosen, correct: marked.items[i].correct, correctIndex: q.correctIndex, explanation: q.explanation }));
  return { ...base, role: "student" as const, status: "submitted" as const, secondsLeft: null, result: { score: attempt.score ?? marked.score, total: attempt.total ?? totalMarks, percent: percentOf(attempt.score ?? marked.score, attempt.total ?? totalMarks), submittedAt: attempt.submittedAt.toISOString(), items } };
}

// The clock starts now and the questions can be fetched. Only once per student.
export async function assessmentStart(ctx: Ctx, actor: Actor, postId: number) {
  const { post, assessment, access } = await loadAssessment(ctx, postId, actor);
  if (!access.isEnrolled) throw new HttpError(403, "Only students of this class can take its exams.");
  const path = attemptPath(assessment.id, actor.id);
  if (!(await ctx.fs.get(path))) {
    const why = (await loadLockReasons(ctx, access.cls.id, actor.id, access.cls.subject)).get(post.id);
    if (why) throw new HttpError(403, why);
  }
  await ctx.fs.transaction(async (tx) => {
    if (await tx.get(path)) return;
    const id = await nextNumericId(tx, "classroomAttempts");
    tx.write({ type: "set", path, mustNotExist: true, data: { id, assessmentId: assessment.id, postId: post.id, classroomId: post.classroomId, studentId: actor.id, startedAt: new Date(), submittedAt: null, score: null, total: null, answers: {} } satisfies AttemptDoc });
  });
  return { ok: true as const };
}

// The server marks the exam the moment it is handed in. Answers after the time limit (plus a short grace) are ignored.
export async function assessmentSubmit(ctx: Ctx, actor: Actor & { displayName: string }, input: { postId: number; answers: Record<string, number> }) {
  const { assessment, access, questions, post } = await loadAssessment(ctx, input.postId, actor);
  if (!access.isEnrolled) throw new HttpError(403, "Only students of this class can take its exams.");
  const path = attemptPath(assessment.id, actor.id);
  const res = await ctx.fs.transaction(async (tx) => {
    const attempt = (await tx.get<AttemptDoc>(path))?.data;
    if (!attempt) throw new HttpError(400, "Start the exam first.");
    if (attempt.submittedAt) throw new HttpError(409, "You have already handed this in.");
    const late = isPastDeadline(attempt.startedAt, assessment.timeLimitMinutes);
    const marked = markAttempt(questions.map((q) => ({ id: q.id, correctIndex: q.correctIndex, marks: q.marks })), late ? {} : input.answers);
    const clean: Record<string, number> = {};
    for (const it of marked.items) if (it.chosen !== null) clean[String(it.questionId)] = it.chosen;
    tx.write({ type: "update", path, data: { submittedAt: new Date(), score: marked.score, total: marked.total, answers: clean } });
    return { marked, late };
  });
  const pct = percentOf(res.marked.score, res.marked.total);
  await notify(ctx, access.cls.tutorId, { type: "class_exam", title: `${actor.displayName} handed in ${post.title || "an exam"}`.slice(0, 100), body: `${res.marked.score}/${res.marked.total} (${pct}%)`, link: "/dashboard" });
  await publish(ctx, channels.classroom(access.cls.id), { kind: "board" });
  return { score: res.marked.score, total: res.marked.total, percent: pct, late: res.late };
}

// The tutor lets one student take the exam again (their old result is removed).
export async function assessmentReset(ctx: Ctx, actor: Actor, attemptId: number) {
  const row = (await ctx.fs.query<AttemptDoc>(C.classroomAttempts, { where: [["id", "==", attemptId]], limit: 1 }))[0];
  if (!row) throw new HttpError(404, "Result not found");
  const post = await getPost(ctx, row.data.postId);
  const a = await getClassAccess(ctx, post.classroomId, actor.id, actor.role);
  if (!(a.isTutor || a.isAdmin)) throw new HttpError(403, "Only the tutor can allow a retake.");
  await ctx.fs.commit([{ type: "delete", path: row.path }]);
  await notify(ctx, row.data.studentId, { type: "class_exam", title: "You can retake an exam", body: `${a.cls.title}: ${post.title || "exam"}`.slice(0, 120), link: "/dashboard" });
  await publish(ctx, channels.classroom(a.cls.id), { kind: "board" });
  return { ok: true as const };
}
