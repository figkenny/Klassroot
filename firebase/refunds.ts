import { COURSE_REFUND_DAYS, classRefundEligible, courseRefundEligible } from "../helpers/classroomRules";
import { HttpError } from "../helpers/HttpError";
import { auditWrite } from "./audit";
import { C } from "./collections";
import type { Ctx } from "./context";
import { nextNumericId } from "./counters";
import type { Tx } from "./firestore";
import { applyLedger, type LedgerInput } from "./money";
import { notificationWrite } from "./notify";
import { reverseRecruitEntries } from "./rewards";

export type RefundInfo = { studentId: number; tutorId: number; title: string; amountKobo: number };
type ClassEnroll = { id: number; classroomId: number; studentId: number; priceKobo: number; tutorKobo: number };
type CourseEnroll = { id: number; courseId: number; studentId: number; priceKobo: number; creatorKobo: number };

// Giving money back for a class or course, inside the caller's transaction. The student gets the FULL price back (Klassroot
// returns its service fee too); the tutor's earning from that student is taken back. If the tutor already withdrew it,
// their balance goes negative until they earn more, so this is the one place a negative balance is allowed.
export async function refundEnrollment(tx: Tx, kind: "class" | "course", targetId: number, studentId: number): Promise<RefundInfo> {
  const enrollPath = kind === "class" ? `${C.classEnrollments}/${targetId}_${studentId}` : `${C.courseEnrollments}/${targetId}_${studentId}`;
  const e = await tx.get<ClassEnroll & CourseEnroll>(enrollPath);
  if (!e) throw new HttpError(404, "That enrollment no longer exists.");
  const parent = await tx.get<{ title: string; tutorId?: number; creatorId?: number; enrolledCount?: number }>(`${kind === "class" ? C.classrooms : C.courses}/${targetId}`);
  if (!parent) throw new HttpError(404, "That enrollment no longer exists.");
  const tutorId = (kind === "class" ? parent.data.tutorId : parent.data.creatorId) as number;
  const title = parent.data.title;
  const earned = kind === "class" ? e.data.tutorKobo : e.data.creatorKobo;
  const entries: LedgerInput[] = [];
  if (e.data.priceKobo > 0) {
    entries.push({ userId: studentId, kind: "refund", amountKobo: e.data.priceKobo, note: `Refund: ${title}`.slice(0, 120) });
    if (earned > 0) entries.push({ userId: tutorId, kind: "refund_clawback", amountKobo: -earned, note: `Refunded student: ${title}`.slice(0, 120) });
  }
  entries.push(...(await reverseRecruitEntries(tx, kind, e.data.id)));
  if (entries.length) await applyLedger(tx, entries, { allowNegative: true });
  if (kind === "class") tx.write({ type: "update", path: `${C.classrooms}/${targetId}`, data: { enrolledCount: Math.max(0, (parent.data.enrolledCount ?? 1) - 1) } });
  else {
    tx.write({ type: "update", path: `${C.courses}/${targetId}`, data: { enrolledCount: Math.max(0, (parent.data.enrolledCount ?? 1) - 1) } });
    for (const p of await tx.query(C.lessonProgress, { where: [["enrollmentId", "==", e.data.id]], limit: 400 })) tx.write({ type: "delete", path: p.path });
  }
  tx.write({ type: "delete", path: enrollPath });
  return { studentId, tutorId, title, amountKobo: e.data.priceKobo };
}

type RefundRequest = { id: number; studentId: number; kind: "class" | "course"; targetId: number; enrollmentId: number; title: string; amountKobo: number; reason: string; status: string; adminNote: string | null; createdAt: Date };
const pendingKey = (r: { studentId: number; kind: string; targetId: number }) => `${C.refundPending}/${r.studentId}_${r.kind}_${r.targetId}`;

// A student asks for their money back. Eligibility is checked here; an admin makes the final decision.
export async function requestRefund(ctx: Ctx, actor: { id: number; displayName: string }, input: { kind: "class" | "course"; targetId: number; reason: string }) {
  const open = await ctx.fs.aggregate(C.refundRequests, { where: [["studentId", "==", actor.id], ["status", "==", "pending"]] }, [{ alias: "n", count: true }]);
  if (open.n >= 5) throw new HttpError(429, "You already have several refund requests waiting. Please wait for a decision.");
  let enrollmentId: number, title: string, amountKobo: number;
  if (input.kind === "class") {
    const [e, c] = await Promise.all([ctx.fs.get<ClassEnroll>(`${C.classEnrollments}/${input.targetId}_${actor.id}`), ctx.fs.get<{ title: string; startsAt: Date }>(`${C.classrooms}/${input.targetId}`)]);
    if (!e || !c) throw new HttpError(404, "You're not enrolled in that class.");
    if (e.data.priceKobo <= 0) throw new HttpError(400, "That class was free, so there is nothing to refund.");
    if (!classRefundEligible(c.data.startsAt)) throw new HttpError(400, "Refunds for a class can only be requested before it starts.");
    ({ id: enrollmentId, priceKobo: amountKobo } = e.data);
    title = c.data.title;
  } else {
    const [e, c] = await Promise.all([ctx.fs.get<CourseEnroll & { examPaid: boolean; createdAt: Date }>(`${C.courseEnrollments}/${input.targetId}_${actor.id}`), ctx.fs.get<{ title: string }>(`${C.courses}/${input.targetId}`)]);
    if (!e || !c) throw new HttpError(404, "You're not enrolled in that course.");
    if (e.data.priceKobo <= 0) throw new HttpError(400, "That course was free, so there is nothing to refund.");
    const attempts = (await ctx.fs.aggregate(C.examAttempts, { where: [["enrollmentId", "==", e.data.id]] }, [{ alias: "n", count: true }])).n;
    if (!courseRefundEligible({ boughtAt: e.data.createdAt, examPaid: !!e.data.examPaid, attempts })) {
      throw new HttpError(400, `Course refunds can be requested within ${COURSE_REFUND_DAYS} days of buying, before you pay for or take the exam.`);
    }
    ({ id: enrollmentId, priceKobo: amountKobo } = e.data);
    title = c.data.title;
  }
  const admins = await ctx.fs.query<{ id: number }>(C.users, { where: [["role", "==", "admin"]], limit: 50 });
  try {
    await ctx.fs.transaction(async (tx) => {
      const id = await nextNumericId(tx, "refundRequests");
      // one waiting request per student and item: this marker can only be created once
      tx.write({ type: "set", path: pendingKey({ studentId: actor.id, ...input }), mustNotExist: true, data: { requestId: id } });
      tx.write({ type: "set", path: `${C.refundRequests}/${id}`, mustNotExist: true, data: { id, studentId: actor.id, kind: input.kind, targetId: input.targetId, enrollmentId, title, amountKobo, reason: input.reason, status: "pending", adminNote: null, decidedBy: null, decidedAt: null, createdAt: new Date() } });
      for (const a of admins) tx.write(notificationWrite(a.data.id, { type: "refund_request", title: "New refund request", body: `${actor.displayName}: ${title}`, link: "/admin" }));
    });
  } catch (e) {
    if (e instanceof Error && /already exists|ALREADY_EXISTS/i.test(e.message)) throw new HttpError(409, "You've already asked for a refund for this. We're reviewing it.");
    throw e;
  }
}

export async function myRefunds(ctx: Ctx, userId: number) {
  const rows = await ctx.fs.query<RefundRequest>(C.refundRequests, { where: [["studentId", "==", userId]], orderBy: [["id", "desc"]], limit: 30 });
  return rows.map(({ data: r }) => ({ id: r.id, kind: r.kind, title: r.title, amountKobo: r.amountKobo, reason: r.reason, status: r.status, adminNote: r.adminNote, createdAt: r.createdAt.toISOString() }));
}

// An admin approves (money returns) or rejects a request.
export async function decideRefund(ctx: Ctx, actorId: number, input: { id: number; approve: boolean; note?: string }) {
  const out = await ctx.fs.transaction(async (tx) => {
    const reqDoc = await tx.get<RefundRequest>(`${C.refundRequests}/${input.id}`);
    if (!reqDoc) throw new HttpError(404, "Request not found");
    const r = reqDoc.data;
    if (r.status !== "pending") throw new HttpError(409, "This request was already decided");
    let approved = input.approve;
    let note = input.note ?? "";
    let tutorId: number | null = null;
    if (approved) {
      try {
        tutorId = (await refundEnrollment(tx, r.kind, r.targetId, r.studentId)).tutorId;
      } catch (e) {
        if (e instanceof HttpError && e.status === 404) {
          // the enrollment is already gone (e.g. the tutor removed and refunded the student)
          approved = false;
          note = "This enrollment no longer exists, so there is nothing left to refund.";
        } else throw e;
      }
    }
    tx.write({ type: "update", path: reqDoc.path, data: { status: approved ? "approved" : "rejected", adminNote: note || null, decidedBy: actorId, decidedAt: new Date() } });
    tx.write({ type: "delete", path: pendingKey(r) });
    tx.write(auditWrite({ actorId, action: approved ? "refund.approved" : "refund.rejected", targetType: r.kind, targetId: r.targetId, detail: `student ${r.studentId}, ${r.amountKobo} kobo${note ? `: ${note}` : ""}` }));
    tx.write(notificationWrite(r.studentId, {
      type: "refund_decision",
      title: approved ? "Refund approved" : "Refund request declined",
      body: approved ? `Your refund for "${r.title}" was approved and the money is back in your balance.` : `Your refund request for "${r.title}" was declined. ${note}`,
      link: "/dashboard",
    }));
    if (approved && tutorId) tx.write(notificationWrite(tutorId, { type: "refund_decision", title: "A student was refunded", body: `A refund for "${r.title}" was approved. Your earning from that student was taken back.`, link: "/dashboard" }));
    return true;
  });
  return out;
}
