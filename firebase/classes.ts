// Classes: create, browse, my classes, close/reopen, reschedule, roster and removing a student (with a full refund).
// Documents: classrooms/{id} (carries enrolledCount) and classEnrollments/{class}_{student}.
import { canonicalSubject } from "../helpers/classSubjects";
import { publisherAvatar, publisherName } from "../helpers/publicName";
import { HttpError } from "../helpers/HttpError";
import type { ClassItem } from "../helpers/classTypes";
import { getUsers } from "./aliases";
import { C } from "./collections";
import type { Ctx } from "./context";
import { nextNumericId } from "./counters";
import { notify, notificationWrite } from "./notify";
import { publish, channels } from "./realtime";
import { refundEnrollment } from "./refunds";
import { requireApprovedTutor } from "./tutorTraining";
import { stillActive } from "./courses";

type Actor = { id: number; role: string; displayName?: string };
export type ClassDoc = { id: number; tutorId: number; title: string; description: string; subject: string; priceKobo: number; capacity: number; startsAt: Date; durationMinutes: number; joinLink: string | null; status: string; enrollUntil: Date | null; enrolledCount: number; createdAt?: Date };
type EnrollDoc = { id: number; classroomId: number; studentId: number; priceKobo: number; tutorKobo: number; createdAt: Date };
export const classPath = (id: number) => `${C.classrooms}/${id}`;
const iso = (d: Date | null) => (d ? d.toISOString() : null);

export async function createClass(ctx: Ctx, actor: Actor, input: { title: string; description: string; level: "secondary" | "higher"; subject: string; priceKobo: number; capacity?: number; startsAt?: string | null; durationMinutes?: number | null; joinLink?: string | null; enrollUntil?: string | null }) {
  await requireApprovedTutor(ctx, actor.id);
  let subject: string;
  if (input.level === "higher") {
    subject = input.subject.replace(/\s+/g, " ");
    if (subject.length < 3 || !/[A-Za-z]/.test(subject) || !/\d/.test(subject)) throw new HttpError(400, "Enter the course code and title, e.g. MAT 101: Elementary Mathematics I");
  } else {
    const known = canonicalSubject(input.subject);
    if (!known) throw new HttpError(400, "Choose a senior secondary school subject from the list");
    subject = known;
  }
  // no start time = an open class that is always available (stored with length 0)
  const scheduled = !!input.startsAt;
  const startsAt = scheduled ? new Date(input.startsAt as string) : new Date();
  if (scheduled && !(startsAt.getTime() > Date.now() + 10 * 60_000)) throw new HttpError(400, "The class must start at least 10 minutes from now.");
  if (scheduled && !input.durationMinutes) throw new HttpError(400, "Enter how many minutes the class lasts, or leave the start time empty.");
  const open = await ctx.fs.aggregate(C.classrooms, { where: [["tutorId", "==", actor.id], ["status", "==", "published"], ["startsAt", ">", new Date()]] }, [{ alias: "n", count: true }]);
  if (open.n >= 20) throw new HttpError(429, "You already have 20 upcoming classes. Close one first.");
  return ctx.fs.transaction(async (tx) => {
    const id = await nextNumericId(tx, "classrooms");
    tx.write({ type: "set", path: classPath(id), mustNotExist: true, data: { id, tutorId: actor.id, title: input.title, description: input.description, subject, priceKobo: input.priceKobo, capacity: input.capacity ?? 0, startsAt, durationMinutes: scheduled ? (input.durationMinutes as number) : 0, joinLink: input.joinLink || null, status: "published", enrollUntil: input.enrollUntil ? new Date(input.enrollUntil) : null, enrolledCount: 0, createdAt: new Date() } satisfies ClassDoc });
    return { id };
  });
}

const toItem = (c: ClassDoc, u: { displayName: string; avatarUrl: string | null; role: string } | undefined, isMine: boolean, isEnrolled: boolean, showLink: boolean): ClassItem => ({
  id: c.id, title: c.title, description: c.description, subject: c.subject, priceKobo: c.priceKobo, capacity: c.capacity, enrolled: c.enrolledCount ?? 0, seatsLeft: c.capacity > 0 ? Math.max(0, c.capacity - (c.enrolledCount ?? 0)) : -1,
  startsAt: c.startsAt.toISOString(), durationMinutes: c.durationMinutes, tutorId: c.tutorId, tutorName: publisherName(u?.role ?? "user", u?.displayName ?? "Tutor"), tutorAvatarUrl: publisherAvatar(u?.role ?? "user", u?.avatarUrl ?? null),
  byKlassroot: u?.role === "admin", isMine, isEnrolled, status: c.status, enrollUntil: iso(c.enrollUntil), joinLink: showLink ? c.joinLink : null,
});
const ended = (c: ClassDoc) => c.durationMinutes > 0 && c.startsAt.getTime() + c.durationMinutes * 60_000 <= Date.now();

// Upcoming and in-progress classes anyone can browse. The join link stays hidden until a student has paid.
export async function listClasses(ctx: Ctx, actor: Actor) {
  const [rows, mine] = await Promise.all([
    ctx.fs.query<ClassDoc>(C.classrooms, { where: [["status", "==", "published"]], orderBy: [["startsAt", "desc"]], limit: 300 }),
    ctx.fs.query<EnrollDoc>(C.classEnrollments, { where: [["studentId", "==", actor.id]], limit: 500 }),
  ]);
  const enrolled = new Set(mine.map((e) => e.data.classroomId));
  const users = await getUsers(ctx, rows.map((r) => r.data.tutorId));
  const items = rows.map((r) => r.data).filter((c) => stillActive(users.get(c.tutorId)))
    .sort((a, b) => Number(ended(a)) - Number(ended(b)) || a.startsAt.getTime() - b.startsAt.getTime()).slice(0, 100);
  return { items: items.map((c) => toItem(c, users.get(c.tutorId), c.tutorId === actor.id, enrolled.has(c.id), c.tutorId === actor.id || enrolled.has(c.id))) };
}

export async function myClasses(ctx: Ctx, actor: Actor) {
  const [enrolls, teaching] = await Promise.all([
    ctx.fs.query<EnrollDoc>(C.classEnrollments, { where: [["studentId", "==", actor.id]], limit: 200 }),
    ctx.fs.query<ClassDoc>(C.classrooms, { where: [["tutorId", "==", actor.id]], orderBy: [["startsAt", "desc"]], limit: 50 }),
  ]);
  const learningDocs = (await Promise.all(enrolls.map((e) => ctx.fs.get<ClassDoc>(classPath(e.data.classroomId))))).filter((d): d is NonNullable<typeof d> => !!d).map((d) => d.data).sort((a, b) => b.startsAt.getTime() - a.startsAt.getTime()).slice(0, 50);
  const users = await getUsers(ctx, [...learningDocs.map((c) => c.tutorId), actor.id]);
  const earned = await Promise.all(teaching.map((t) => ctx.fs.aggregate(C.classEnrollments, { where: [["classroomId", "==", t.data.id]] }, [{ alias: "s", sumField: "tutorKobo" }])));
  return {
    learning: learningDocs.map((c) => toItem(c, users.get(c.tutorId), false, true, true)),
    teaching: teaching.map((t, i) => ({ ...toItem(t.data, users.get(actor.id), true, false, true), earnedKobo: earned[i].s })),
  };
}

// Stops new enrollments. Students who already paid keep their access.
export async function setClassStatus(ctx: Ctx, actor: Actor, classId: number, status: "closed" | "published") {
  await ctx.fs.transaction(async (tx) => {
    const c = await tx.get<ClassDoc>(classPath(classId));
    if (!c || c.data.tutorId !== actor.id) throw new HttpError(404, "Class not found");
    tx.write({ type: "update", path: c.path, data: { status } });
  });
  return { ok: true as const };
}

// Students who already joined keep their seat; each is notified and a post tells everyone on the class board.
export async function rescheduleClass(ctx: Ctx, actor: Actor, input: { classId: number; startsAt: string; durationMinutes: number; joinLink?: string; enrollUntil?: string | null }) {
  const startsAt = new Date(input.startsAt);
  if (!(startsAt.getTime() > Date.now() + 5 * 60_000)) throw new HttpError(400, "Choose a new start time at least 5 minutes from now.");
  const cls = (await ctx.fs.get<ClassDoc>(classPath(input.classId)))?.data;
  if (!cls || cls.tutorId !== actor.id) throw new HttpError(404, "Class not found");
  const when = startsAt.toLocaleString("en-GB", { weekday: "short", day: "numeric", month: "short", hour: "numeric", minute: "2-digit", timeZone: "Africa/Lagos" });
  const students = await ctx.fs.query<EnrollDoc>(C.classEnrollments, { where: [["classroomId", "==", cls.id]], limit: 1000 });
  await ctx.fs.transaction(async (tx) => {
    tx.write({ type: "update", path: classPath(cls.id), data: { startsAt, durationMinutes: input.durationMinutes, ...(input.joinLink ? { joinLink: input.joinLink } : {}), ...(input.enrollUntil === undefined ? {} : { enrollUntil: input.enrollUntil === null ? null : new Date(input.enrollUntil) }) } });
    const pid = await nextNumericId(tx, "classroomPosts");
    tx.write({ type: "set", path: `${C.classroomPosts}/${pid}`, mustNotExist: true, data: { id: pid, classroomId: cls.id, authorId: actor.id, body: `This class has been rescheduled. New time: ${when} (Nigeria time), ${input.durationMinutes} minutes.`, kind: "other", title: null, subject: null, topic: null, diagram: null, attachments: [], attachmentIds: [], assessment: null, commentCount: 0, recentCommenterIds: [], createdAt: new Date() } });
  });
  // notify in chunks (a commit holds at most 500 writes)
  for (let i = 0; i < students.length; i += 400) {
    await ctx.fs.commit(students.slice(i, i + 400).map((s) => notificationWrite(s.data.studentId, { type: "class_rescheduled", title: `Class rescheduled: ${cls.title}`.slice(0, 100), body: `New time: ${when} (Nigeria time).`, link: "/dashboard" })));
  }
  await publish(ctx, channels.classroom(cls.id), { kind: "board" });
  return { ok: true as const };
}

// The class roster, for the tutor who teaches it.
export async function classStudents(ctx: Ctx, actor: Actor, classId: number) {
  const cls = (await ctx.fs.get<ClassDoc>(classPath(classId)))?.data;
  if (!cls || (cls.tutorId !== actor.id && actor.role !== "admin")) throw new HttpError(404, "Class not found");
  const rows = (await ctx.fs.query<EnrollDoc>(C.classEnrollments, { where: [["classroomId", "==", cls.id]], orderBy: [["id", "asc"]], limit: 1000 })).map((d) => d.data);
  const users = await getUsers(ctx, rows.map((r) => r.studentId));
  return { items: rows.map((r) => ({ studentId: r.studentId, name: users.get(r.studentId)?.displayName ?? "Member", avatarUrl: users.get(r.studentId)?.avatarUrl ?? null, paidKobo: r.priceKobo, joinedAt: r.createdAt.toISOString() })) };
}

// A tutor removes a student: always a full refund, and the seat is freed straight away.
export async function removeStudent(ctx: Ctx, actor: Actor, input: { classId: number; studentId: number; reason?: string }) {
  const info = await ctx.fs.transaction(async (tx) => {
    const cls = await tx.get<ClassDoc>(classPath(input.classId));
    if (!cls || cls.data.tutorId !== actor.id) throw new HttpError(404, "Class not found");
    if (!(await tx.get(`${C.classEnrollments}/${input.classId}_${input.studentId}`))) throw new HttpError(404, "That student isn't in this class.");
    return refundEnrollment(tx, "class", input.classId, input.studentId);
  });
  await notify(ctx, info.studentId, { type: "class_removed", title: "You were removed from a class", body: `You were removed from "${info.title}"` + (info.amountKobo > 0 ? " and your payment was refunded to your balance." : ".") + (input.reason ? ` Reason: ${input.reason}` : ""), link: "/dashboard" });
  return { refundedKobo: info.amountKobo };
}
