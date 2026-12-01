// Admin: announcements (news), the news picture library and course approval.
import { asNewsCategory } from "../helpers/newsRules";
import { HttpError } from "../helpers/HttpError";
import { getUsers } from "./aliases";
import { auditWrite } from "./audit";
import { C } from "./collections";
import type { Ctx } from "./context";
import { nextNumericId } from "./counters";
import { notify } from "./notify";
import { deleteFile, getInfo, publicUrl, signedPrivateUrl, uploadSlot } from "./storage";

type Actor = { id: number };
const iso = (d: Date) => new Date(d).toISOString();
const MAX_NEWS_PICTURE_BYTES = 3 * 1024 * 1024;

// ---- news ----
type NewsDoc = { id: number; title: string; body: string; category: string; pinned: boolean; published: boolean; publishedAt: Date; updatedAt: Date; imageUrl: string | null; videoUrl: string | null; createdBy?: number };

export async function adminNews(ctx: Ctx) {
  const rows = await ctx.fs.query<NewsDoc>(C.newsPosts, { orderBy: [["id", "desc"]], limit: 200 });
  return { items: rows.map(({ data: r }) => ({ id: r.id, title: r.title, body: r.body, category: asNewsCategory(r.category), pinned: r.pinned, published: r.published, publishedAt: iso(r.publishedAt), updatedAt: iso(r.updatedAt), imageUrl: r.imageUrl ?? null, videoUrl: r.videoUrl ?? null })) };
}

export async function saveNews(ctx: Ctx, actor: Actor, input: { id?: number; title: string; body: string; category: string; pinned: boolean; published: boolean; imageUrl?: string }) {
  const now = new Date();
  return ctx.fs.transaction(async (tx) => {
    if (input.id) {
      const cur = await tx.get<NewsDoc>(`${C.newsPosts}/${input.id}`);
      if (!cur) throw new HttpError(404, "Post not found");
      tx.write({ type: "update", path: cur.path, data: { title: input.title, body: input.body, category: input.category, pinned: input.pinned, published: input.published, ...(input.imageUrl !== undefined ? { imageUrl: input.imageUrl || null } : {}), ...(input.published && !cur.data.published ? { publishedAt: now } : {}), updatedAt: now } });
      tx.write(auditWrite({ actorId: actor.id, action: "news.updated", targetType: "news", targetId: cur.data.id, detail: input.title }));
      return { id: cur.data.id };
    }
    const id = await nextNumericId(tx, "newsPosts");
    tx.write({ type: "set", path: `${C.newsPosts}/${id}`, mustNotExist: true, data: { id, title: input.title, body: input.body, category: input.category, pinned: input.pinned, published: input.published, imageUrl: input.imageUrl || null, videoUrl: null, createdBy: actor.id, publishedAt: now, createdAt: now, updatedAt: now } });
    tx.write(auditWrite({ actorId: actor.id, action: input.published ? "news.published" : "news.drafted", targetType: "news", targetId: id, detail: input.title }));
    return { id };
  });
}

export async function deleteNews(ctx: Ctx, actor: Actor, id: number) {
  const cur = await ctx.fs.get<NewsDoc>(`${C.newsPosts}/${id}`);
  if (cur) await ctx.fs.commit([{ type: "delete", path: cur.path }, auditWrite({ actorId: actor.id, action: "news.deleted", targetType: "news", targetId: id, detail: cur.data.title })]);
  return { ok: true as const };
}

// ---- news pictures ----
type PictureDoc = { id: number; url: string; storageKey: string; name: string; createdBy: number; createdAt: Date };

export async function newsPictures(ctx: Ctx) {
  const rows = await ctx.fs.query<PictureDoc>(C.newsPictures, { orderBy: [["id", "desc"]], limit: 200 });
  return { items: rows.map(({ data: r }) => ({ id: r.id, url: r.url, name: r.name, createdAt: iso(r.createdAt) })) };
}
export async function newsPictureSlot(ctx: Ctx, sizeBytes: number) {
  const photoKey = `news/${crypto.randomUUID()}.jpg`;
  const res = await uploadSlot(ctx, { visibility: "public", filename: photoKey, contentType: "image/jpeg", sizeBytes });
  if (!res.ok) throw new HttpError(500, "Could not start the upload. Please try again.");
  return { presignedUrl: res.presignedUrl, headers: res.headers, photoKey };
}
export async function saveNewsPicture(ctx: Ctx, actor: Actor, input: { photoKey: string; name: string }) {
  const info = await getInfo(ctx, { visibility: "public", filename: input.photoKey });
  if (!info.exists) throw new HttpError(400, "The picture didn't finish uploading. Please try again.");
  if (info.sizeBytes > MAX_NEWS_PICTURE_BYTES) throw new HttpError(400, "That picture is too large.");
  const url = publicUrl(input.photoKey);
  const id = await ctx.fs.transaction(async (tx) => {
    const n = await nextNumericId(tx, "newsPictures");
    tx.write({ type: "set", path: `${C.newsPictures}/${n}`, mustNotExist: true, data: { id: n, url, storageKey: input.photoKey, name: input.name, createdBy: actor.id, createdAt: new Date() } });
    tx.write(auditWrite({ actorId: actor.id, action: "news.picture_added", targetType: "news_picture", targetId: n, detail: input.name || input.photoKey }));
    return n;
  });
  return { id, url };
}
export async function deleteNewsPicture(ctx: Ctx, actor: Actor, id: number) {
  const pic = await ctx.fs.get<PictureDoc>(`${C.newsPictures}/${id}`);
  if (!pic) throw new HttpError(404, "Picture not found");
  const using = await ctx.fs.query<NewsDoc>(C.newsPosts, { where: [["imageUrl", "==", pic.data.url]], limit: 200 });
  const now = new Date();
  await ctx.fs.commit([
    ...using.map((p) => ({ type: "update" as const, path: p.path, data: { imageUrl: null, updatedAt: now } })),
    { type: "delete" as const, path: pic.path },
    auditWrite({ actorId: actor.id, action: "news.picture_removed", targetType: "news_picture", targetId: id, detail: pic.data.url }),
  ]);
  // the file goes last: the records are already gone, so a storage hiccup must not undo them
  let purged = true;
  try { await deleteFile(ctx, { visibility: "public", filename: pic.data.storageKey }); } catch (e) { purged = false; console.error("news picture purge failed", pic.data.storageKey, e); }
  return { ok: true as const, removedFromPosts: using.length, purged };
}

// ---- course approval ----
type CourseRow = { id: number; creatorId: number; title: string; description: string; category: string; status: string; adminNote: string | null; priceKobo: number; examFeeKobo: number; certificateFeeKobo: number; passMarkPercent: number; createdAt: Date };
type LessonRow = { courseId: number; position: number; title: string; content: string; videoUrl: string | null; videoKey: string | null };
type QuestionRow = { courseId: number; position?: number; id: number; question: string; options: string[]; correctIndex: number };

// Courses waiting for review come first, then the newest others (50 in all).
export async function adminCourses(ctx: Ctx) {
  const [pending, rest] = await Promise.all([
    ctx.fs.query<CourseRow>(C.courses, { where: [["status", "==", "pending"]], orderBy: [["id", "desc"]], limit: 50 }),
    ctx.fs.query<CourseRow>(C.courses, { orderBy: [["id", "desc"]], limit: 50 }),
  ]);
  const seen = new Set(pending.map((p) => p.data.id));
  const courses = [...pending, ...rest.filter((r) => !seen.has(r.data.id))].slice(0, 50);
  const users = await getUsers(ctx, courses.map((c) => c.data.creatorId));
  const items = await Promise.all(courses.map(async ({ data: c }) => {
    const [lessons, questions] = await Promise.all([
      ctx.fs.query<LessonRow>(C.courseLessons, { where: [["courseId", "==", c.id]], orderBy: [["position", "asc"]], limit: 100 }),
      ctx.fs.query<QuestionRow>(C.courseQuestions, { where: [["courseId", "==", c.id]], limit: 200 }),
    ]);
    return {
      id: c.id, title: c.title, description: c.description, category: c.category, creatorName: users.get(c.creatorId)?.displayName ?? "Tutor", status: c.status, adminNote: c.adminNote ?? null,
      priceKobo: c.priceKobo, examFeeKobo: c.examFeeKobo, certificateFeeKobo: c.certificateFeeKobo, passMarkPercent: c.passMarkPercent, createdAt: iso(c.createdAt),
      lessons: await Promise.all(lessons.map(async ({ data: l }) => ({ title: l.title, content: l.content, videoUrl: l.videoUrl ?? null, videoPlayUrl: l.videoKey ? await signedPrivateUrl(ctx, l.videoKey, 3600) : null }))),
      questions: questions.map((q) => q.data).sort((a, b) => (a.position ?? a.id) - (b.position ?? b.id)).map((q) => ({ question: q.question, options: q.options, correctIndex: q.correctIndex })),
    };
  }));
  return { items };
}

export async function decideCourse(ctx: Ctx, actor: Actor, input: { id: number; approve: boolean; note: string }) {
  const course = await ctx.fs.transaction(async (tx) => {
    const c = await tx.get<CourseRow>(`${C.courses}/${input.id}`);
    if (!c) throw new HttpError(404, "Course not found");
    if (c.data.status !== "pending") throw new HttpError(409, "This course was already reviewed");
    tx.write({ type: "update", path: c.path, data: { status: input.approve ? "published" : "rejected", adminNote: input.note || null, publishedAt: input.approve ? new Date() : null } });
    tx.write(auditWrite({ actorId: actor.id, action: input.approve ? "course.approved" : "course.rejected", targetType: "course", targetId: c.data.id, detail: `${c.data.title}${input.note ? `: ${input.note}` : ""}` }));
    return c.data;
  });
  await notify(ctx, course.creatorId, {
    type: "course_decision",
    title: input.approve ? "Your course is live" : "Your course needs changes",
    body: input.approve ? `"${course.title}" is now published.` : `"${course.title}" was not approved. ${input.note}`,
    link: "/dashboard",
  });
  return { ok: true as const };
}
