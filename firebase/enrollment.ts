// Paying for classes, courses, exams and certificates. Every function moves the student's money, the tutor's earning, the
// recruiter commission and the enrollment record in ONE Firestore transaction. Prices come from the database, never the browser.
import { accountState } from "../helpers/accountStatus";
import { HttpError } from "../helpers/HttpError";
import { splitClassroomPrice } from "../helpers/classroomRules";
import type { UserDoc } from "./auth";
import { C } from "./collections";
import type { Ctx } from "./context";
import { nextNumericId } from "./counters";
import { InsufficientFundsError, applyLedger, type LedgerInput } from "./money";
import { notificationWrite } from "./notify";
import { REFERRAL_MIN_DEPOSIT_KOBO, kpAvailable, kpDiscount, recruitEntries, rewardReferral } from "./rewards";

const NO_FUNDS = "Insufficient Balance, Add Funds to Your Account";
const note = (prefix: string, title: string) => `${prefix}${title}`.slice(0, 120);
// turns the money core's error into the message members already see
const withFunds = async <T>(fn: () => Promise<T>): Promise<T> => {
  try {
    return await fn();
  } catch (e) {
    if (e instanceof InsufficientFundsError) throw new HttpError(400, NO_FUNDS);
    throw e;
  }
};

type ClassDoc = { id: number; tutorId: number; title: string; priceKobo: number; capacity: number; status: string; enrollUntil: Date | null; enrolledCount?: number };
type CourseDoc = { enrolledCount?: number; id: number; title: string; priceKobo: number; status: string; creatorId: number; examFeeKobo: number; certificateFeeKobo: number; passMarkPercent: number; maxAttempts: number; examMinutes: number };
type EnrollDoc = { id: number; priceKobo: number; examPaid?: boolean; certificatePaid?: boolean };

export async function enrollInClass(ctx: Ctx, actor: { id: number; displayName: string; role: string }, input: { classId: number; useKp?: boolean }) {
  if (actor.role === "admin") throw new HttpError(403, "Admin accounts can't enroll in classes.");
  const kpAvail = input.useKp ? await kpAvailable(ctx, actor.id) : 0; // read before the transaction: a very small race on points is accepted
  const classPath = `${C.classrooms}/${input.classId}`;
  const enrollPath = `${C.classEnrollments}/${input.classId}_${actor.id}`;

  const result = await withFunds(() =>
    ctx.fs.transaction(async (tx) => {
      const cls = await tx.get<ClassDoc>(classPath);
      if (!cls || cls.data.status !== "published") throw new HttpError(404, "This class isn't available.");
      const c = cls.data;
      if (c.tutorId === actor.id) throw new HttpError(400, "You can't enroll in your own class.");
      const tutor = await tx.get<UserDoc>(`${C.users}/${c.tutorId}`);
      if (!tutor || accountState({ suspendedUntil: tutor.data.suspendedUntil, removedAt: tutor.data.removedAt }) !== "active") throw new HttpError(404, "This class isn't available.");
      if (c.enrollUntil && c.enrollUntil.getTime() <= Date.now()) throw new HttpError(400, "Enrollment for this class has closed.");
      if (await tx.get(enrollPath)) throw new HttpError(409, "You're already enrolled in this class.");
      const taken = c.enrolledCount ?? 0;
      if (c.capacity > 0 && taken >= c.capacity) throw new HttpError(409, "This class is full.");

      const split = splitClassroomPrice(c.priceKobo);
      let kpUsed = 0;
      let paidKobo = c.priceKobo;
      if (input.useKp && c.priceKobo > 0) {
        const d = kpDiscount(kpAvail, split.feeKobo); // points only ever reduce Klassroot's own fee; the tutor keeps their full share
        kpUsed = d.kpUsed;
        paidKobo = c.priceKobo - d.discountKobo;
      }
      const feeKobo = paidKobo - split.tutorKobo;
      const id = await nextNumericId(tx, "classEnrollments");
      tx.write({ type: "set", path: enrollPath, mustNotExist: true, data: { id, classroomId: c.id, studentId: actor.id, priceKobo: paidKobo, tutorKobo: split.tutorKobo, feeKobo, kpUsed, createdAt: new Date() } });
      tx.write({ type: "update", path: classPath, data: { enrolledCount: taken + 1 } });
      if (kpUsed > 0) tx.write({ type: "set", path: `${C.kpLedger}/${crypto.randomUUID().replace(/-/g, "")}`, data: { userId: actor.id, kind: "spend", amount: -kpUsed, note: note("Class fee discount: ", c.title), season: null, day: null, createdAt: new Date() } });
      if (c.priceKobo > 0) {
        const entries: LedgerInput[] = [
          { userId: actor.id, kind: "classroom_payment", amountKobo: -paidKobo, note: note("Class: ", c.title) },
          { userId: c.tutorId, kind: "classroom_earning", amountKobo: split.tutorKobo, note: note("Student enrolled in: ", c.title) },
          ...(await recruitEntries(tx, { tutorId: c.tutorId, source: "class", enrollmentId: id, part: "enrol", earnedKobo: split.tutorKobo, title: c.title })),
        ];
        await applyLedger(tx, entries);
      }
      tx.write(notificationWrite(c.tutorId, { type: "class_enrollment", title: "New student enrolled", body: `${actor.displayName} joined "${c.title}".`, link: "/dashboard" }));
      tx.write(notificationWrite(actor.id, { type: "class_enrollment", title: "You're enrolled", body: `You're in "${c.title}". Open Classes → My classes for the class link.`, link: "/dashboard" }));
      return { priceKobo: c.priceKobo };
    })
  );
  // a paid enrollment counts as the "first real action" for a referred member
  if (result.priceKobo >= REFERRAL_MIN_DEPOSIT_KOBO) await rewardReferral(ctx, actor.id);
}

export async function enrollInCourse(ctx: Ctx, actor: { id: number; displayName: string; role: string }, input: { courseId: number }) {
  if (actor.role === "admin") throw new HttpError(403, "Admin accounts can't enroll in courses.");
  const coursePath = `${C.courses}/${input.courseId}`;
  const enrollPath = `${C.courseEnrollments}/${input.courseId}_${actor.id}`;
  const info = await withFunds(() =>
    ctx.fs.transaction(async (tx) => {
      const course = await tx.get<CourseDoc>(coursePath);
      if (!course || course.data.status !== "published") throw new HttpError(404, "This course isn't available.");
      const c = course.data;
      const creator = await tx.get<UserDoc>(`${C.users}/${c.creatorId}`);
      if (!creator || accountState({ suspendedUntil: creator.data.suspendedUntil, removedAt: creator.data.removedAt }) !== "active") throw new HttpError(404, "This course isn't available.");
      if (c.creatorId === actor.id) throw new HttpError(400, "You can't enroll in your own course.");
      if (await tx.get(enrollPath)) throw new HttpError(409, "You're already enrolled in this course.");
      // admin-created courses: the platform keeps the whole price
      const creatorKobo = creator.data.role === "admin" ? 0 : splitClassroomPrice(c.priceKobo).tutorKobo;
      const id = await nextNumericId(tx, "courseEnrollments");
      tx.write({ type: "set", path: enrollPath, mustNotExist: true, data: { id, courseId: c.id, studentId: actor.id, priceKobo: c.priceKobo, creatorKobo, feeKobo: c.priceKobo - creatorKobo, examPaid: false, certificatePaid: false, examCreatorKobo: 0, certCreatorKobo: 0, createdAt: new Date() } });
      if (c.priceKobo > 0) {
        const entries: LedgerInput[] = [{ userId: actor.id, kind: "course_payment", amountKobo: -c.priceKobo, note: note("Course: ", c.title) }];
        if (creatorKobo > 0) {
          entries.push({ userId: c.creatorId, kind: "course_earning", amountKobo: creatorKobo, note: note("Student enrolled in: ", c.title) });
          entries.push(...(await recruitEntries(tx, { tutorId: c.creatorId, source: "course", enrollmentId: id, part: "enrol", earnedKobo: creatorKobo, title: c.title })));
        }
        await applyLedger(tx, entries);
      }
      tx.write({ type: "update", path: coursePath, data: { enrolledCount: (c.enrolledCount ?? 0) + 1 } });
      if (creatorKobo > 0) tx.write(notificationWrite(c.creatorId, { type: "course_enrollment", title: "New course student", body: `${actor.displayName} enrolled in "${c.title}".`, link: "/dashboard" }));
      return { priceKobo: c.priceKobo };
    })
  );
  if (info.priceKobo >= REFERRAL_MIN_DEPOSIT_KOBO) await rewardReferral(ctx, actor.id);
}

// The student's enrollment with the course's exam settings, and whether every lesson is done.
export async function loadExamContext(ctx: Ctx, courseId: number, studentId: number) {
  const [enrollment, course] = await Promise.all([ctx.fs.get<EnrollDoc>(`${C.courseEnrollments}/${courseId}_${studentId}`), ctx.fs.get<CourseDoc>(`${C.courses}/${courseId}`)]);
  if (!enrollment || !course) throw new HttpError(403, "Enroll in this course first.");
  const creator = await ctx.fs.get<UserDoc>(`${C.users}/${course.data.creatorId}`);
  const [total, done] = await Promise.all([
    ctx.fs.aggregate(C.courseLessons, { where: [["courseId", "==", courseId]] }, [{ alias: "n", count: true }]),
    ctx.fs.aggregate(C.lessonProgress, { where: [["enrollmentId", "==", enrollment.data.id]] }, [{ alias: "n", count: true }]),
  ]);
  return { enrollmentId: enrollment.data.id, enrollPath: enrollment.path, examPaid: !!enrollment.data.examPaid, certificatePaid: !!enrollment.data.certificatePaid, title: course.data.title, creatorId: course.data.creatorId, creatorRole: creator?.data.role ?? "user", examFeeKobo: course.data.examFeeKobo ?? 0, certificateFeeKobo: course.data.certificateFeeKobo ?? 0, allLessonsDone: total.n > 0 && done.n >= total.n };
}

type Ctx2 = Awaited<ReturnType<typeof loadExamContext>>;
// shared by the exam fee and the certificate fee: the same service fee as on course prices is kept by Klassroot
async function payCourseFee(ctx: Ctx, actor: { id: number }, c: Ctx2, kind: "exam" | "cert") {
  const fee = kind === "exam" ? c.examFeeKobo : c.certificateFeeKobo;
  const flag = kind === "exam" ? "examPaid" : "certificatePaid";
  await withFunds(() =>
    ctx.fs.transaction(async (tx) => {
      const fresh = await tx.get<EnrollDoc>(c.enrollPath);
      if (!fresh) throw new HttpError(403, "Enroll in this course first.");
      if (fresh.data[flag]) return; // already paid (two taps at once)
      const creatorKobo = c.creatorRole === "admin" ? 0 : splitClassroomPrice(fee).tutorKobo;
      const entries: LedgerInput[] = [{ userId: actor.id, kind: "course_payment", amountKobo: -fee, note: note(kind === "exam" ? "Exam fee: " : "Certificate: ", c.title) }];
      if (creatorKobo > 0) {
        entries.push({ userId: c.creatorId, kind: "course_earning", amountKobo: creatorKobo, note: note(kind === "exam" ? "Exam fee from a student: " : "Certificate fee from a student: ", c.title) });
        entries.push(...(await recruitEntries(tx, { tutorId: c.creatorId, source: "course", enrollmentId: c.enrollmentId, part: kind, earnedKobo: creatorKobo, title: c.title })));
      }
      await applyLedger(tx, entries);
      tx.write({ type: "update", path: c.enrollPath, data: kind === "exam" ? { examPaid: true, examCreatorKobo: creatorKobo } : { certificatePaid: true, certCreatorKobo: creatorKobo } });
    })
  );
}

export async function payExamFee(ctx: Ctx, actor: { id: number }, courseId: number) {
  const c = await loadExamContext(ctx, courseId, actor.id);
  if (!c.allLessonsDone) throw new HttpError(400, "Finish all the lessons before registering for the exam.");
  if (c.examPaid || c.examFeeKobo === 0) return;
  await payCourseFee(ctx, actor, c, "exam");
}

export async function payCertificateFee(ctx: Ctx, actor: { id: number }, courseId: number): Promise<{ code: string }> {
  const c = await loadExamContext(ctx, courseId, actor.id);
  const cert = (await ctx.fs.query<{ code: string }>(C.certificates, { where: [["enrollmentId", "==", c.enrollmentId]], limit: 1 }))[0];
  if (!cert) throw new HttpError(400, "Pass the exam first to earn your certificate.");
  if (c.certificatePaid || c.certificateFeeKobo === 0) return { code: cert.data.code };
  await payCourseFee(ctx, actor, c, "cert");
  return { code: cert.data.code };
}
