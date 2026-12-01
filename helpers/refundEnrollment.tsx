import type { Kysely } from "kysely";
import type { DB } from "./schema";
import { HttpError } from "./HttpError";
import { reverseRecruitCommissions } from "./tutorRecruit";

// Backend only. Giving money back for a class or course. Runs inside the caller's transaction.
// The student gets the FULL price back (Klassroot returns its service fee too); the tutor's earning from that
// student is taken back. If the tutor already withdrew it, their balance goes negative until they earn more.
export type RefundInfo = { studentId: number; tutorId: number; title: string; amountKobo: number };

export async function refundClassEnrollment(trx: Kysely<DB>, enrollmentId: number): Promise<RefundInfo> {
  const e = await trx
    .selectFrom("classroomEnrollments")
    .innerJoin("classrooms", "classrooms.id", "classroomEnrollments.classroomId")
    .select([
      "classroomEnrollments.id",
      "classroomEnrollments.studentId",
      "classroomEnrollments.priceKobo",
      "classroomEnrollments.tutorKobo",
      "classrooms.tutorId",
      "classrooms.title",
    ])
    .where("classroomEnrollments.id", "=", enrollmentId)
    .forUpdate()
    .executeTakeFirst();
  if (!e) throw new HttpError(404, "That enrollment no longer exists.");
  if (e.priceKobo > 0) {
    await trx
      .insertInto("ledgerEntries")
      .values({ userId: e.studentId, kind: "refund", amountKobo: e.priceKobo, note: `Refund: ${e.title}`.slice(0, 120) })
      .execute();
    if (e.tutorKobo > 0) {
      await trx
        .insertInto("ledgerEntries")
        .values({ userId: e.tutorId, kind: "refund_clawback", amountKobo: -e.tutorKobo, note: `Refunded student: ${e.title}`.slice(0, 120) })
        .execute();
    }
  }
  await reverseRecruitCommissions(trx, "class", e.id);
  await trx.deleteFrom("classroomEnrollments").where("id", "=", e.id).execute();
  return { studentId: e.studentId, tutorId: e.tutorId, title: e.title, amountKobo: e.priceKobo };
}

export async function refundCourseEnrollment(trx: Kysely<DB>, enrollmentId: number): Promise<RefundInfo> {
  const e = await trx
    .selectFrom("courseEnrollments")
    .innerJoin("courses", "courses.id", "courseEnrollments.courseId")
    .select([
      "courseEnrollments.id",
      "courseEnrollments.studentId",
      "courseEnrollments.priceKobo",
      "courseEnrollments.creatorKobo",
      "courses.creatorId",
      "courses.title",
    ])
    .where("courseEnrollments.id", "=", enrollmentId)
    .forUpdate()
    .executeTakeFirst();
  if (!e) throw new HttpError(404, "That enrollment no longer exists.");
  if (e.priceKobo > 0) {
    await trx
      .insertInto("ledgerEntries")
      .values({ userId: e.studentId, kind: "refund", amountKobo: e.priceKobo, note: `Refund: ${e.title}`.slice(0, 120) })
      .execute();
    if (e.creatorKobo > 0) {
      await trx
        .insertInto("ledgerEntries")
        .values({ userId: e.creatorId, kind: "refund_clawback", amountKobo: -e.creatorKobo, note: `Refunded student: ${e.title}`.slice(0, 120) })
        .execute();
    }
  }
  // lesson progress and exam records for this enrollment are removed with it
  await reverseRecruitCommissions(trx, "course", e.id);
  await trx.deleteFrom("courseEnrollments").where("id", "=", e.id).execute();
  return { studentId: e.studentId, tutorId: e.creatorId, title: e.title, amountKobo: e.priceKobo };
}