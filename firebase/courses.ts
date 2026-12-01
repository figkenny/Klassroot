// Courses: the shop, a course's page, creating and editing, the exam, certificates, reviews and the tutor's extras.
// Documents: courses/{id} (carries enrolledCount, lessonCount, outcomes[], estimatedMinutes, requirements), courseLessons/{id},
// courseQuestions/{id}, lessonQuizQuestions/{id}, courseReviews/{enrollmentId}, examAttempts/{id}, certificates/{enrollmentId}.
import { accountState } from "../helpers/accountStatus";
import { COURSE_REFUND_DAYS, MAX_VIDEO_BYTES, VIDEO_TYPES, videoBytesMatch, type VideoType } from "../helpers/classroomRules";
import { CERT_CODE_ALPHABET, CERT_CODE_PATTERN, gradeExam } from "../helpers/courseRules";
import { HttpError } from "../helpers/HttpError";
import { publisherAvatar, publisherName } from "../helpers/publicName";
import { getUsers } from "./aliases";
import { auditWrite } from "./audit";
import { C } from "./collections";
import type { Ctx } from "./context";
import { nextNumericId } from "./counters";
import { notifyAdmins, notify } from "./notify";
import { getInfo, readBytes, signedPrivateUrl, uploadSlot } from "./storage";
import { completeTutorTraining, getTrainingCourseId, isApprovedTutor, type TutorAppDoc } from "./tutorTraining";
import { loadExamContext } from "./enrollment";

type Actor = { id: number; role: string; displayName?: string };
type Outcome = { id: number; text: string; lessonIds: number[] };
export type CourseDoc = {
  id: number; creatorId: number; title: string; description: string; category: string; priceKobo: number; examFeeKobo: number; certificateFeeKobo: number; passMarkPercent: number; maxAttempts: number; examMinutes: number;
  status: string; adminNote: string | null; publishedAt: Date | null; createdAt: Date; enrolledCount: number; lessonCount: number; estimatedMinutes: number | null; requirements: string | null; outcomes: Outcome[];
};
type LessonDoc = { id: number; courseId: number; position: number; title: string; content: string; videoUrl: string | null; videoKey: string | null };
type QuestionDoc = { id: number; courseId: number; position: number; question: string; options: string[]; correctIndex: number };
type QuizQ = { id: number; courseId: number; lessonId: number; position: number; question: string; options: string[]; correctIndex: number; explanation: string; active: boolean };
type EnrollDoc = { id: number; courseId: number; studentId: number; examPaid: boolean; certificatePaid: boolean; creatorKobo: number; examCreatorKobo: number; certCreatorKobo: number };
type AttemptDoc = { id: number; enrollmentId: number; courseId: number; studentId: number; questionIds: number[]; startedAt: Date; submittedAt: Date | null; scorePercent: number | null; passed: boolean | null };
type CertDoc = { code: string; enrollmentId: number; courseId: number; studentId: number; studentName: string; courseTitle: string; scorePercent: number; issuedAt: Date };
type ReviewDoc = { id: number; enrollmentId: number; courseId: number; studentId: number; rating: number; comment: string; createdAt: Date; updatedAt: Date };
const coursePath = (id: number) => `${C.courses}/${id}`;
export const stillActive = (u?: { suspendedUntil?: Date | null; removedAt?: Date | null }) => !!u && accountState({ suspendedUntil: u.suspendedUntil ?? null, removedAt: u.removedAt ?? null }) === "active";

// ---- the shop ----
export async function listCourses(ctx: Ctx, actor: Actor) {
  const [rows, mine] = await Promise.all([
    ctx.fs.query<CourseDoc>(C.courses, { where: [["status", "==", "published"]], orderBy: [["id", "desc"]], limit: 100 }),
    ctx.fs.query<EnrollDoc>(C.courseEnrollments, { where: [["studentId", "==", actor.id]], limit: 500 }),
  ]);
  const enrolled = new Set(mine.map((e) => e.data.courseId));
  const users = await getUsers(ctx, rows.map((r) => r.data.creatorId));
  return {
    items: rows
      .filter((r) => stillActive(users.get(r.data.creatorId))) // a suspended or removed creator's courses are hidden
      .map(({ data: c }) => {
        const u = users.get(c.creatorId)!;
        return {
          id: c.id, title: c.title, description: c.description, category: c.category, priceKobo: c.priceKobo, examFeeKobo: c.examFeeKobo, certificateFeeKobo: c.certificateFeeKobo, passMarkPercent: c.passMarkPercent,
          creatorId: c.creatorId, creatorName: publisherName(u.role, u.displayName), creatorAvatarUrl: publisherAvatar(u.role, u.avatarUrl), byKlassroot: u.role === "admin",
          lessonCount: c.lessonCount ?? 0, enrolledCount: c.enrolledCount ?? 0, isEnrolled: enrolled.has(c.id), isMine: c.creatorId === actor.id,
        };
      }),
  };
}

export async function myCourses(ctx: Ctx, actor: Actor) {
  const [enrolls, teaching] = await Promise.all([
    ctx.fs.query<EnrollDoc>(C.courseEnrollments, { where: [["studentId", "==", actor.id]], orderBy: [["id", "desc"]], limit: 50 }),
    ctx.fs.query<CourseDoc>(C.courses, { where: [["creatorId", "==", actor.id]], orderBy: [["id", "desc"]], limit: 50 }),
  ]);
  const learning = await Promise.all(enrolls.map(async ({ data: e }) => {
    const [course, done, passed, cert] = await Promise.all([
      ctx.fs.get<CourseDoc>(coursePath(e.courseId)),
      ctx.fs.aggregate(C.lessonProgress, { where: [["enrollmentId", "==", e.id]] }, [{ alias: "n", count: true }]),
      ctx.fs.query<AttemptDoc>(C.examAttempts, { where: [["enrollmentId", "==", e.id], ["passed", "==", true]], limit: 1 }),
      ctx.fs.get<CertDoc>(`${C.certificates}/${e.id}`),
    ]);
    const c = course?.data;
    return { courseId: e.courseId, title: c?.title ?? "Course", category: c?.category ?? "", lessonsDone: done.n, lessonsTotal: c?.lessonCount ?? 0, passed: passed.length > 0, certificateCode: cert?.data.code ?? null, certificateUnlocked: !!cert && (e.certificatePaid || (c?.certificateFeeKobo ?? 0) === 0) };
  }));
  const teachingOut = await Promise.all(teaching.map(async ({ data: c }) => {
    const s = await ctx.fs.aggregate(C.courseEnrollments, { where: [["courseId", "==", c.id]] }, [{ alias: "a", sumField: "creatorKobo" }, { alias: "b", sumField: "examCreatorKobo" }, { alias: "c", sumField: "certCreatorKobo" }]);
    return { id: c.id, title: c.title, status: c.status, adminNote: c.adminNote, enrolled: c.enrolledCount ?? 0, earnedKobo: s.a + s.b + s.c };
  }));
  return { learning, teaching: teachingOut };
}

export async function ratingSummary(ctx: Ctx, courseId: number) {
  const r = await ctx.fs.aggregate(C.courseReviews, { where: [["courseId", "==", courseId]] }, [{ alias: "n", count: true }, { alias: "s", sumField: "rating" }]);
  return r.n ? { avg: Math.round((r.s / r.n) * 10) / 10, count: r.n } : null;
}

// ---- one course ----
// Lesson text and video links are only sent to enrolled students, the creator and admins.
export async function getCourse(ctx: Ctx, actor: Actor, id: number) {
  const cd = await ctx.fs.get<CourseDoc>(coursePath(id));
  if (!cd) throw new HttpError(404, "Course not found");
  const c = cd.data;
  const isAdmin = actor.role === "admin";
  const isMine = c.creatorId === actor.id;
  const enrollment = (await ctx.fs.get<EnrollDoc>(`${C.courseEnrollments}/${c.id}_${actor.id}`))?.data;
  const access = !!enrollment || isMine || isAdmin;
  if (c.status !== "published" && !access) throw new HttpError(404, "Course not found");
  const [lessons, creator, qn, quizQs, rating, profile, app] = await Promise.all([
    ctx.fs.query<LessonDoc>(C.courseLessons, { where: [["courseId", "==", c.id]], orderBy: [["position", "asc"]], limit: 100 }),
    ctx.fs.get<{ displayName: string; avatarUrl: string | null; role: string }>(`${C.users}/${c.creatorId}`),
    ctx.fs.aggregate(C.courseQuestions, { where: [["courseId", "==", c.id]] }, [{ alias: "n", count: true }]),
    ctx.fs.query<QuizQ>(C.lessonQuizQuestions, { where: [["courseId", "==", c.id], ["active", "==", true]], limit: 1000 }),
    ratingSummary(ctx, c.id),
    ctx.fs.get<{ headline?: string; sampleKind?: string | null }>(`${C.tutorProfiles}/${c.creatorId}`),
    ctx.fs.get<TutorAppDoc>(`${C.tutorApplications}/${c.creatorId}`),
  ]);
  const ls = lessons.map((l) => l.data);
  const done = enrollment ? new Set((await ctx.fs.query<{ lessonId: number }>(C.lessonProgress, { where: [["enrollmentId", "==", enrollment.id]], limit: 200 })).map((r) => r.data.lessonId)) : new Set<number>();
  const playUrls = await Promise.all(ls.map((l) => (access && l.videoKey ? signedPrivateUrl(ctx, l.videoKey, 86400) : Promise.resolve(null))));
  const quizN = new Map<number, number>();
  for (const q of quizQs) quizN.set(q.data.lessonId, (quizN.get(q.data.lessonId) ?? 0) + 1);
  let exam = null as null | Record<string, unknown>;
  if (enrollment) {
    const [attempts, cert] = await Promise.all([ctx.fs.query<AttemptDoc>(C.examAttempts, { where: [["enrollmentId", "==", enrollment.id]], limit: 50 }), ctx.fs.get<CertDoc>(`${C.certificates}/${enrollment.id}`)]);
    const scores = attempts.map((a) => a.data.scorePercent).filter((n): n is number => n !== null);
    exam = {
      examPaid: enrollment.examPaid || c.examFeeKobo === 0, attemptsUsed: attempts.length, allLessonsDone: ls.length > 0 && ls.every((l) => done.has(l.id)), passed: attempts.some((a) => a.data.passed === true),
      bestScore: scores.length ? Math.max(...scores) : null, certificateCode: cert?.data.code ?? null, certificateUnlocked: !!cert && (enrollment.certificatePaid || c.certificateFeeKobo === 0),
    };
  }
  const role = creator?.data.role ?? "user";
  return {
    id: c.id, title: c.title, description: c.description, category: c.category, priceKobo: c.priceKobo, examFeeKobo: c.examFeeKobo, certificateFeeKobo: c.certificateFeeKobo, passMarkPercent: c.passMarkPercent,
    maxAttempts: c.maxAttempts, examMinutes: c.examMinutes, status: c.status, adminNote: isMine || isAdmin ? c.adminNote : null, questionCount: qn.n, lessonCount: ls.length, creatorId: c.creatorId,
    creatorName: publisherName(role, creator?.data.displayName ?? "Tutor"), creatorAvatarUrl: publisherAvatar(role, creator?.data.avatarUrl ?? null), byKlassroot: role === "admin",
    enrolledCount: c.enrolledCount ?? 0, isEnrolled: !!enrollment, isMine, access,
    lessons: ls.map((l, i) => ({ id: l.id, position: l.position, title: l.title, content: access ? l.content : null, videoUrl: access ? l.videoUrl : null, videoPlayUrl: playUrls[i], completed: done.has(l.id), quizQuestions: quizN.get(l.id) ?? 0 })),
    exam, estimatedMinutes: c.estimatedMinutes ?? null, requirements: c.requirements ?? null, outcomes: (c.outcomes ?? []).map((o) => o.text), rating,
    tutorHeadline: role === "admin" ? null : profile?.data.headline || app?.data.headline || null, hasSample: !!profile?.data.sampleKind, refundDays: COURSE_REFUND_DAYS,
  };
}

export async function lessonComplete(ctx: Ctx, actor: Actor, input: { courseId: number; lessonId: number }) {
  const enrollment = (await ctx.fs.get<EnrollDoc>(`${C.courseEnrollments}/${input.courseId}_${actor.id}`))?.data;
  if (!enrollment) throw new HttpError(403, "Enroll in this course first.");
  const lesson = (await ctx.fs.get<LessonDoc>(`${C.courseLessons}/${input.lessonId}`))?.data;
  if (!lesson || lesson.courseId !== input.courseId) throw new HttpError(404, "Lesson not found");
  const path = `${C.lessonProgress}/${enrollment.id}_${lesson.id}`;
  if (!(await ctx.fs.get(path))) await ctx.fs.commit([{ type: "set", path, data: { enrollmentId: enrollment.id, lessonId: lesson.id, courseId: input.courseId, createdAt: new Date() } }]);
  return { ok: true as const };
}

// PUBLIC: anyone can check a certificate code. Only fully paid certificates show, and only the name, course, score and date.
export async function verifyCertificate(ctx: Ctx, rawCode: string) {
  const code = rawCode.trim().toUpperCase();
  if (!CERT_CODE_PATTERN.test(code)) return { valid: false as const };
  const cert = (await ctx.fs.query<CertDoc>(C.certificates, { where: [["code", "==", code]], limit: 1 }))[0]?.data;
  if (!cert) return { valid: false as const };
  const [enr, course] = await Promise.all([ctx.fs.get<EnrollDoc>(`${C.courseEnrollments}/${cert.courseId}_${cert.studentId}`), ctx.fs.get<CourseDoc>(coursePath(cert.courseId))]);
  if (!enr || !course || !(enr.data.certificatePaid || course.data.certificateFeeKobo === 0)) return { valid: false as const };
  return { valid: true as const, code: cert.code, studentName: cert.studentName, courseTitle: cert.courseTitle, scorePercent: cert.scorePercent, issuedAt: cert.issuedAt.toISOString() };
}

// ---- creating and editing ----
export async function assertVideoUploaded(ctx: Ctx, key: string) {
  const type = key.split(".").pop() as VideoType;
  const info = await getInfo(ctx, { visibility: "private", filename: key });
  if (!info.exists) throw new HttpError(400, "A lesson video didn't finish uploading. Please upload it again.");
  if (info.sizeBytes > MAX_VIDEO_BYTES) throw new HttpError(400, "A lesson video is too large (100 MB maximum).");
  const bytes = await readBytes(ctx, { visibility: "private", filename: key }, 16);
  if (bytes && !videoBytesMatch(type, bytes)) throw new HttpError(400, "One of the files isn't a valid video. Please upload an MP4, WebM or MOV video.");
}
export async function videoUploadSlot(ctx: Ctx, actor: Actor, input: { fileType: VideoType; sizeBytes: number }) {
  if (actor.role !== "admin" && !(await isApprovedTutor(ctx, actor.id))) throw new HttpError(403, "Only approved tutors can upload course videos.");
  const videoKey = `course-video/${actor.id}/${crypto.randomUUID()}.${input.fileType}`;
  const res = await uploadSlot(ctx, { visibility: "private", filename: videoKey, contentType: VIDEO_TYPES[input.fileType], sizeBytes: input.sizeBytes });
  if (!res.ok) throw new HttpError(500, "Could not start the upload. Please try again.");
  return { presignedUrl: res.presignedUrl, headers: res.headers, videoKey };
}

type LessonIn = { id?: number; title: string; content: string; videoUrl?: string; videoKey?: string | null };
type QuestionIn = { id?: number; question: string; options: string[]; correctIndex: number };
export type CourseIn = { title: string; description: string; category: string; priceKobo: number; examFeeKobo: number; certificateFeeKobo: number; passMarkPercent: number; maxAttempts: number; examMinutes: number; lessons: LessonIn[]; questions: QuestionIn[] };

// Approved tutors and admins publish straight away. The admin team is told about every new course.
export async function createCourse(ctx: Ctx, actor: Actor, input: CourseIn) {
  const isAdmin = actor.role === "admin";
  if (!isAdmin && !(await isApprovedTutor(ctx, actor.id))) throw new HttpError(403, "Only fully onboarded tutors can create courses. Finish your onboarding under Classes → Teach (training exam and platform fee).");
  if (!isAdmin) {
    const today = await ctx.fs.aggregate(C.courses, { where: [["creatorId", "==", actor.id], ["createdAt", ">", new Date(Date.now() - 24 * 3600_000)]] }, [{ alias: "n", count: true }]);
    if (today.n >= 10) throw new HttpError(429, "You've created 10 courses today. Please try again tomorrow.");
  }
  for (const l of input.lessons) {
    if (l.videoKey) {
      if (!l.videoKey.startsWith(`course-video/${actor.id}/`)) throw new HttpError(403, "Invalid video file");
      await assertVideoUploaded(ctx, l.videoKey);
    }
  }
  const now = new Date();
  const id = await ctx.fs.transaction(async (tx) => {
    const cid = await nextNumericId(tx, "courses");
    tx.write({ type: "set", path: coursePath(cid), mustNotExist: true, data: { id: cid, creatorId: actor.id, title: input.title, description: input.description, category: input.category, priceKobo: input.priceKobo, examFeeKobo: input.examFeeKobo, certificateFeeKobo: input.certificateFeeKobo, passMarkPercent: input.passMarkPercent, maxAttempts: input.maxAttempts, examMinutes: input.examMinutes, status: "published", adminNote: null, publishedAt: now, createdAt: now, enrolledCount: 0, lessonCount: input.lessons.length, estimatedMinutes: null, requirements: null, outcomes: [] } satisfies CourseDoc });
    for (const [i, l] of input.lessons.entries()) {
      const lid = await nextNumericId(tx, "courseLessons");
      tx.write({ type: "set", path: `${C.courseLessons}/${lid}`, mustNotExist: true, data: { id: lid, courseId: cid, position: i + 1, title: l.title, content: l.content, videoUrl: l.videoUrl || null, videoKey: l.videoKey ?? null } satisfies LessonDoc });
    }
    for (const [i, q] of input.questions.entries()) {
      const qid = await nextNumericId(tx, "courseQuestions");
      tx.write({ type: "set", path: `${C.courseQuestions}/${qid}`, mustNotExist: true, data: { id: qid, courseId: cid, position: i + 1, question: q.question, options: q.options, correctIndex: q.correctIndex } satisfies QuestionDoc });
    }
    if (isAdmin) tx.write(auditWrite({ actorId: actor.id, action: "course.created", targetType: "course", targetId: cid, detail: input.title }));
    return cid;
  });
  if (!isAdmin) await notifyAdmins(ctx, { type: "course_published", title: "New course published", body: `${actor.displayName} published "${input.title}".`, link: "/admin" });
  return { id, status: "published" as const };
}

// Students who already enrolled keep their access and progress: lessons and questions are updated in place.
export async function updateCourse(ctx: Ctx, actor: Actor, input: CourseIn & { id: number }) {
  const isAdmin = actor.role === "admin";
  const existing = (await ctx.fs.get<CourseDoc>(coursePath(input.id)))?.data;
  if (!existing || (!isAdmin && existing.creatorId !== actor.id)) throw new HttpError(404, "Course not found");
  if (existing.status === "archived") throw new HttpError(400, "This course was removed and can't be edited.");
  for (const l of input.lessons) {
    if (l.videoKey && !(l.videoKey.startsWith(`course-video/${actor.id}/`) || l.videoKey.startsWith(`course-video/${existing.creatorId}/`))) throw new HttpError(403, "Invalid video file");
  }
  const oldKeys = new Set((await ctx.fs.query<LessonDoc>(C.courseLessons, { where: [["courseId", "==", existing.id]], limit: 100 })).map((r) => r.data.videoKey).filter((k): k is string => !!k));
  for (const l of input.lessons) if (l.videoKey && !oldKeys.has(l.videoKey)) await assertVideoUploaded(ctx, l.videoKey);
  // Tutors' edits go live straight away. A course an admin REJECTED must be re-approved by an admin.
  const newStatus = isAdmin ? (existing.status === "pending" || existing.status === "rejected" ? existing.status : "published") : existing.status === "rejected" ? "pending" : "published";
  await ctx.fs.transaction(async (tx) => {
    const cur = (await tx.get<CourseDoc>(coursePath(existing.id)))!.data;
    tx.write({ type: "update", path: coursePath(existing.id), data: { title: input.title, description: input.description, category: input.category, priceKobo: input.priceKobo, examFeeKobo: input.examFeeKobo, certificateFeeKobo: input.certificateFeeKobo, passMarkPercent: input.passMarkPercent, maxAttempts: input.maxAttempts, examMinutes: input.examMinutes, status: newStatus, lessonCount: input.lessons.length, ...(isAdmin ? {} : { adminNote: null }), ...(newStatus === "published" ? { publishedAt: cur.publishedAt ?? new Date() } : { publishedAt: null }) } });
    const lessons = await tx.query<LessonDoc>(C.courseLessons, { where: [["courseId", "==", existing.id]], limit: 100 });
    const lessonIds = new Set(lessons.map((l) => l.data.id));
    const keepL = new Set<number>();
    for (const l of input.lessons) if (l.id) { if (!lessonIds.has(l.id)) throw new HttpError(400, "A lesson doesn't belong to this course."); keepL.add(l.id); }
    for (const l of lessons) if (!keepL.has(l.data.id)) tx.write({ type: "delete", path: l.path });
    for (const [i, l] of input.lessons.entries()) {
      const data = { position: i + 1, title: l.title, content: l.content, videoUrl: l.videoUrl || null, videoKey: l.videoKey ?? null };
      if (l.id) tx.write({ type: "update", path: `${C.courseLessons}/${l.id}`, data });
      else { const lid = await nextNumericId(tx, "courseLessons"); tx.write({ type: "set", path: `${C.courseLessons}/${lid}`, mustNotExist: true, data: { id: lid, courseId: existing.id, ...data } }); }
    }
    const qs = await tx.query<QuestionDoc>(C.courseQuestions, { where: [["courseId", "==", existing.id]], limit: 100 });
    const qIds = new Set(qs.map((q) => q.data.id));
    const keepQ = new Set<number>();
    for (const q of input.questions) if (q.id) { if (!qIds.has(q.id)) throw new HttpError(400, "A question doesn't belong to this course."); keepQ.add(q.id); }
    for (const q of qs) if (!keepQ.has(q.data.id)) tx.write({ type: "delete", path: q.path });
    for (const [i, q] of input.questions.entries()) {
      const data = { position: i + 1, question: q.question, options: q.options, correctIndex: q.correctIndex };
      if (q.id) tx.write({ type: "update", path: `${C.courseQuestions}/${q.id}`, data });
      else { const qid = await nextNumericId(tx, "courseQuestions"); tx.write({ type: "set", path: `${C.courseQuestions}/${qid}`, mustNotExist: true, data: { id: qid, courseId: existing.id, ...data } }); }
    }
    if (isAdmin) tx.write(auditWrite({ actorId: actor.id, action: "course.edited", targetType: "course", targetId: existing.id, detail: input.title }));
  });
  if (!isAdmin) await notifyAdmins(ctx, { type: "course_review", title: newStatus === "pending" ? "Course resubmitted: review needed" : "Course updated", body: `${actor.displayName} updated "${input.title}".`, link: "/admin" });
  return { status: newStatus as "pending" | "published" };
}

// The full course, correct answers included, for its creator and admins.
export async function courseForEdit(ctx: Ctx, actor: Actor, id: number) {
  const c = (await ctx.fs.get<CourseDoc>(coursePath(id)))?.data;
  if (!c || (actor.role !== "admin" && c.creatorId !== actor.id)) throw new HttpError(404, "Course not found");
  const [lessons, questions] = await Promise.all([
    ctx.fs.query<LessonDoc>(C.courseLessons, { where: [["courseId", "==", c.id]], orderBy: [["position", "asc"]], limit: 100 }),
    ctx.fs.query<QuestionDoc>(C.courseQuestions, { where: [["courseId", "==", c.id]], orderBy: [["position", "asc"]], limit: 100 }),
  ]);
  return {
    id: c.id, title: c.title, description: c.description, category: c.category, priceKobo: c.priceKobo, examFeeKobo: c.examFeeKobo, certificateFeeKobo: c.certificateFeeKobo, passMarkPercent: c.passMarkPercent, maxAttempts: c.maxAttempts, examMinutes: c.examMinutes, status: c.status,
    lessons: lessons.map(({ data: l }) => ({ id: l.id, title: l.title, content: l.content, videoUrl: l.videoUrl ?? "", videoKey: l.videoKey })),
    questions: questions.map(({ data: q }) => ({ id: q.id, question: q.question, options: q.options, correctIndex: q.correctIndex })),
  };
}

// A course nobody bought is deleted. If students already paid, it is archived: hidden from the shop but they keep everything.
export async function removeCourse(ctx: Ctx, actor: Actor, courseId: number) {
  const isAdmin = actor.role === "admin";
  return ctx.fs.transaction(async (tx) => {
    const cd = await tx.get<CourseDoc>(coursePath(courseId));
    if (!cd || (!isAdmin && cd.data.creatorId !== actor.id)) throw new HttpError(404, "Course not found");
    const sold = (await tx.query(C.courseEnrollments, { where: [["courseId", "==", courseId]], limit: 1 })).length > 0;
    let result: "deleted" | "archived";
    if (!sold) {
      for (const col of [C.courseLessons, C.courseQuestions, C.lessonQuizQuestions]) for (const d of await tx.query(col, { where: [["courseId", "==", courseId]], limit: 400 })) tx.write({ type: "delete", path: d.path });
      tx.write({ type: "delete", path: cd.path });
      result = "deleted";
    } else {
      tx.write({ type: "update", path: cd.path, data: { status: "archived" } });
      result = "archived";
    }
    if (isAdmin) tx.write(auditWrite({ actorId: actor.id, action: `course.${result}`, targetType: "course", targetId: courseId, detail: cd.data.title }));
    return { result };
  });
}

// ---- the tutor's extras: time, requirements, outcomes (linked to lessons) and lesson quizzes ----
export type ExtrasInput = { courseId: number; estimatedMinutes: number | null; requirements: string; outcomes: { id?: number; text: string; lessonIds: number[] }[]; quizzes: { lessonId: number; questions: { id?: number; question: string; options: string[]; correctIndex: number; explanation: string }[] }[] };
async function ownCourse(ctx: Ctx, actor: Actor, courseId: number) {
  const c = await ctx.fs.get<CourseDoc>(coursePath(courseId));
  if (!c || (actor.role !== "admin" && c.data.creatorId !== actor.id)) throw new HttpError(404, "Course not found");
  return c.data;
}
export async function getCourseExtras(ctx: Ctx, actor: Actor, courseId: number) {
  const c = await ownCourse(ctx, actor, courseId);
  const [lessons, questions] = await Promise.all([
    ctx.fs.query<LessonDoc>(C.courseLessons, { where: [["courseId", "==", courseId]], orderBy: [["position", "asc"]], limit: 100 }),
    ctx.fs.query<QuizQ>(C.lessonQuizQuestions, { where: [["courseId", "==", courseId], ["active", "==", true]], limit: 1000 }),
  ]);
  return {
    estimatedMinutes: c.estimatedMinutes ?? null, requirements: c.requirements ?? "", outcomes: (c.outcomes ?? []).map((o) => ({ id: o.id, text: o.text, lessonIds: o.lessonIds })),
    lessons: lessons.map(({ data: l }) => ({ id: l.id, title: l.title, questions: questions.map((q) => q.data).filter((q) => q.lessonId === l.id).sort((a, b) => a.position - b.position).map((q) => ({ id: q.id, question: q.question, options: q.options, correctIndex: q.correctIndex, explanation: q.explanation })) })),
  };
}
// Existing outcomes and questions are updated in place so learners' results are kept; a question learners already answered is switched off instead of deleted.
export async function saveCourseExtras(ctx: Ctx, actor: Actor, input: ExtrasInput) {
  await ownCourse(ctx, actor, input.courseId);
  const lessons = await ctx.fs.query<LessonDoc>(C.courseLessons, { where: [["courseId", "==", input.courseId]], limit: 100 });
  const lessonIds = new Set(lessons.map((l) => l.data.id));
  await ctx.fs.transaction(async (tx) => {
    const cur = (await tx.get<CourseDoc>(coursePath(input.courseId)))!.data;
    const have = new Set((cur.outcomes ?? []).map((o) => o.id));
    for (const o of input.outcomes) if (o.id !== undefined && !have.has(o.id)) throw new HttpError(400, "An outcome doesn't belong to this course.");
    const outcomes: Outcome[] = [];
    for (const o of input.outcomes) {
      const oid = o.id ?? (await nextNumericId(tx, "courseOutcomes"));
      outcomes.push({ id: oid, text: o.text, lessonIds: Array.from(new Set(o.lessonIds)).filter((l) => lessonIds.has(l)) });
    }
    tx.write({ type: "update", path: coursePath(input.courseId), data: { estimatedMinutes: input.estimatedMinutes, requirements: input.requirements.trim() ? input.requirements.trim() : null, outcomes } });
    for (const quiz of input.quizzes) {
      if (!lessonIds.has(quiz.lessonId)) throw new HttpError(400, "A quiz was attached to a lesson that isn't in this course.");
      const existing = await tx.query<QuizQ>(C.lessonQuizQuestions, { where: [["lessonId", "==", quiz.lessonId]], limit: 200 });
      const ids = new Set(existing.map((q) => q.data.id));
      const kept = new Set<number>();
      for (const q of quiz.questions) if (q.id !== undefined) { if (!ids.has(q.id)) throw new HttpError(400, "A quiz question doesn't belong to this lesson."); kept.add(q.id); }
      for (const e of existing) {
        if (kept.has(e.data.id)) continue;
        const answered = (await tx.query(`lessonQuizAnswers`, { where: [["questionId", "==", e.data.id]], limit: 1 })).length > 0;
        tx.write(answered ? { type: "update", path: e.path, data: { active: false } } : { type: "delete", path: e.path });
      }
      for (const [i, q] of quiz.questions.entries()) {
        const vals = { position: i + 1, question: q.question, options: q.options, correctIndex: q.correctIndex, explanation: q.explanation, active: true };
        if (q.id !== undefined) tx.write({ type: "update", path: `${C.lessonQuizQuestions}/${q.id}`, data: vals });
        else { const qid = await nextNumericId(tx, "lessonQuizQuestions"); tx.write({ type: "set", path: `${C.lessonQuizQuestions}/${qid}`, mustNotExist: true, data: { id: qid, courseId: input.courseId, lessonId: quiz.lessonId, ...vals } }); }
      }
    }
  });
  return { ok: true as const };
}

// ---- reviews: only learners with a real enrolment, one per enrolment ----
export async function saveCourseReview(ctx: Ctx, actor: Actor, input: { courseId: number; rating: number; comment: string }) {
  const enr = (await ctx.fs.get<EnrollDoc>(`${C.courseEnrollments}/${input.courseId}_${actor.id}`))?.data;
  if (!enr) throw new HttpError(403, "Enroll in this course first.");
  if (!Number.isInteger(input.rating) || input.rating < 1 || input.rating > 5) throw new HttpError(400, "Choose a rating from 1 to 5.");
  const path = `${C.courseReviews}/${enr.id}`;
  const now = new Date();
  await ctx.fs.transaction(async (tx) => {
    const ex = await tx.get<ReviewDoc>(path);
    if (ex) tx.write({ type: "update", path, data: { rating: input.rating, comment: input.comment, updatedAt: now } });
    else tx.write({ type: "set", path, mustNotExist: true, data: { id: enr.id, enrollmentId: enr.id, courseId: input.courseId, studentId: actor.id, rating: input.rating, comment: input.comment, createdAt: now, updatedAt: now } satisfies ReviewDoc });
  });
  return { ok: true as const };
}
export async function deleteCourseReview(ctx: Ctx, actor: Actor, courseId: number) {
  const enr = (await ctx.fs.get<EnrollDoc>(`${C.courseEnrollments}/${courseId}_${actor.id}`))?.data;
  if (!enr) throw new HttpError(403, "Enroll in this course first.");
  await ctx.fs.commit([{ type: "delete", path: `${C.courseReviews}/${enr.id}` }]);
  return { ok: true as const };
}
export async function courseReviews(ctx: Ctx, actor: Actor, courseId: number) {
  const c = (await ctx.fs.get<CourseDoc>(coursePath(courseId)))?.data;
  if (!c || (c.status === "pending" && c.creatorId !== actor.id && actor.role !== "admin")) throw new HttpError(404, "Course not found");
  const [enrolled, rows, summary] = await Promise.all([
    ctx.fs.get(`${C.courseEnrollments}/${c.id}_${actor.id}`),
    ctx.fs.query<ReviewDoc>(C.courseReviews, { where: [["courseId", "==", c.id]], orderBy: [["createdAt", "desc"]], limit: 50 }),
    ratingSummary(ctx, c.id),
  ]);
  const users = await getUsers(ctx, rows.map((r) => r.data.studentId));
  const items = rows.map(({ data: r }) => ({ id: r.id, name: users.get(r.studentId)?.displayName ?? "Member", avatarUrl: users.get(r.studentId)?.avatarUrl ?? null, rating: r.rating, comment: r.comment, createdAt: r.createdAt.toISOString(), edited: r.updatedAt.getTime() - r.createdAt.getTime() > 1000, mine: r.studentId === actor.id }));
  return { summary: summary ?? { avg: 0, count: 0 }, items, canReview: !!enrolled, hasMine: items.some((i) => i.mine) };
}

// ---- the exam ----
const shuffle = <T,>(a: T[]): T[] => { const o = [...a]; for (let i = o.length - 1; i > 0; i--) { const j = Math.floor(Math.random() * (i + 1)); [o[i], o[j]] = [o[j], o[i]]; } return o; };
const loadQuestions = async (ctx: Ctx, ids: number[]) => (await Promise.all(ids.map((id) => ctx.fs.get<QuestionDoc>(`${C.courseQuestions}/${id}`)))).filter((q): q is NonNullable<typeof q> => !!q).map((q) => q.data);

// Starts (or resumes) an exam attempt. Correct answers are never sent to the browser.
export async function examStart(ctx: Ctx, actor: Actor, courseId: number) {
  const x = await loadExamContext(ctx, courseId, actor.id);
  const course = (await ctx.fs.get<CourseDoc>(coursePath(courseId)))!.data;
  if (!x.allLessonsDone) throw new HttpError(400, "Finish all the lessons before taking the exam.");
  if (x.examFeeKobo > 0 && !x.examPaid) throw new HttpError(400, "Pay the exam fee first.");
  const attempts = (await ctx.fs.query<AttemptDoc>(C.examAttempts, { where: [["enrollmentId", "==", x.enrollmentId]], orderBy: [["id", "desc"]], limit: 50 })).map((d) => d.data);
  if (attempts.some((a) => a.passed === true)) throw new HttpError(400, "You've already passed this exam.");
  const limitMs = course.examMinutes * 60_000;
  const open = attempts.find((a) => a.submittedAt === null);
  let attemptId: number, questionIds: number[], startedAt: Date;
  if (open && Date.now() < open.startedAt.getTime() + limitMs) {
    ({ id: attemptId, questionIds, startedAt } = open); // resume: can't be used to re-roll the questions
  } else {
    if (attempts.length >= course.maxAttempts) {
      if (open) await ctx.fs.commit([{ type: "update", path: `${C.examAttempts}/${open.id}`, data: { submittedAt: new Date(), scorePercent: 0, passed: false } }]);
      throw new HttpError(400, "You've used all your attempts for this exam.");
    }
    const all = await ctx.fs.query<QuestionDoc>(C.courseQuestions, { where: [["courseId", "==", courseId]], limit: 100 });
    questionIds = shuffle(all.map((q) => q.data.id));
    startedAt = new Date();
    attemptId = await ctx.fs.transaction(async (tx) => {
      if (open) tx.write({ type: "update", path: `${C.examAttempts}/${open.id}`, data: { submittedAt: new Date(), scorePercent: 0, passed: false } }); // an abandoned, timed-out attempt counts as failed
      const id = await nextNumericId(tx, "examAttempts");
      tx.write({ type: "set", path: `${C.examAttempts}/${id}`, mustNotExist: true, data: { id, enrollmentId: x.enrollmentId, courseId, studentId: actor.id, questionIds, startedAt, submittedAt: null, scorePercent: null, passed: null } satisfies AttemptDoc });
      return id;
    });
  }
  if (questionIds.length === 0) throw new HttpError(400, "This exam has no questions yet. Please contact the tutor.");
  const qs = await loadQuestions(ctx, questionIds);
  const byId = new Map(qs.map((q) => [q.id, q]));
  return { attemptId, endsAt: new Date(startedAt.getTime() + limitMs).toISOString(), minutes: course.examMinutes, questions: questionIds.map((id) => byId.get(id)).filter((q): q is QuestionDoc => !!q).map((q) => ({ id: q.id, question: q.question, options: q.options })) };
}

const GRACE_MS = 60_000;
const newCertificateCode = () => {
  const part = () => Array.from(crypto.getRandomValues(new Uint8Array(4)), (b) => CERT_CODE_ALPHABET[b % CERT_CODE_ALPHABET.length]).join("");
  return `JA-${part()}-${part()}-${part()}`;
};
// Grades on the server from the stored correct answers. A late submission fails.
export async function examSubmit(ctx: Ctx, actor: Actor & { displayName: string }, input: { attemptId: number; answers: { questionId: number; choice: number }[] }) {
  const attempt = (await ctx.fs.get<AttemptDoc>(`${C.examAttempts}/${input.attemptId}`))?.data;
  if (!attempt || attempt.studentId !== actor.id) throw new HttpError(404, "Exam attempt not found");
  if (attempt.submittedAt) throw new HttpError(409, "This attempt was already submitted.");
  const course = (await ctx.fs.get<CourseDoc>(coursePath(attempt.courseId)))!.data;
  const timedOut = Date.now() > attempt.startedAt.getTime() + course.examMinutes * 60_000 + GRACE_MS;
  const qs = await loadQuestions(ctx, attempt.questionIds);
  const graded = timedOut ? { scorePercent: 0, passed: false } : gradeExam(qs, input.answers, course.passMarkPercent);
  let certificateCode: string | null = null;
  await ctx.fs.transaction(async (tx) => {
    const fresh = await tx.get<AttemptDoc>(`${C.examAttempts}/${attempt.id}`);
    if (!fresh || fresh.data.submittedAt) throw new HttpError(409, "This attempt was already submitted.");
    tx.write({ type: "update", path: fresh.path, data: { submittedAt: new Date(), scorePercent: graded.scorePercent, passed: graded.passed } });
    if (graded.passed) {
      const certPath = `${C.certificates}/${attempt.enrollmentId}`;
      const ex = await tx.get<CertDoc>(certPath);
      if (ex) certificateCode = ex.data.code;
      else {
        certificateCode = newCertificateCode();
        tx.write({ type: "set", path: certPath, mustNotExist: true, data: { code: certificateCode, enrollmentId: attempt.enrollmentId, courseId: attempt.courseId, studentId: actor.id, studentName: actor.displayName, courseTitle: course.title, scorePercent: graded.scorePercent, issuedAt: new Date() } satisfies CertDoc });
      }
    }
  });
  if (graded.passed && certificateCode) {
    try {
      if ((await getTrainingCourseId(ctx)) === attempt.courseId) await completeTutorTraining(ctx, actor.id);
    } catch (e) {
      console.error("tutor training completion failed (the Teach screen will retry)", e);
    }
  }
  const used = await ctx.fs.aggregate(C.examAttempts, { where: [["enrollmentId", "==", attempt.enrollmentId]] }, [{ alias: "n", count: true }]);
  await notify(ctx, actor.id, {
    type: "exam_result", title: graded.passed ? "You passed the exam" : "Exam result",
    body: graded.passed ? `Congratulations! You scored ${graded.scorePercent}% in "${course.title}". Your certificate is ready.` : `You scored ${graded.scorePercent}% in "${course.title}". The pass mark is ${course.passMarkPercent}%.`,
    link: "/dashboard",
  });
  return { scorePercent: graded.scorePercent, passed: graded.passed, passMark: course.passMarkPercent, timedOut, certificateCode, attemptsLeft: Math.max(0, course.maxAttempts - used.n) };
}
