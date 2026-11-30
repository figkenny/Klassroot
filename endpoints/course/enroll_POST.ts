import { db } from "../../helpers/db";
import { accountState } from "../../helpers/accountStatus";
import { getBalanceKobo } from "../../helpers/getBalanceKobo";
import { HttpError } from "../../helpers/HttpError";
import { notify } from "../../helpers/notify";
import { REFERRAL_MIN_DEPOSIT_KOBO, rewardReferral } from "../../helpers/rewardReferral";
import { splitClassroomPrice } from "../../helpers/classroomRules";
import { payRecruitCommission } from "../../helpers/tutorRecruit";
import { runEndpoint } from "../../helpers/runEndpoint";
import { schema, type OutputType } from "./enroll_POST.schema";

// Buying a course: price comes from the database; the student is charged and the creator credited
// (minus the service fee) in ONE transaction.
export async function handle(request: Request) {
  return runEndpoint(request, { rule: "any", schema }, async (actor, input) => {
    if (actor.role === "admin") throw new HttpError(403, "Admin accounts can't enroll in courses.");

    const info = await db.transaction().execute(async (trx) => {
      const course = await trx
        .selectFrom("courses")
        .innerJoin("users", "users.id", "courses.creatorId")
        .select(["courses.id", "courses.title", "courses.priceKobo", "courses.status", "courses.creatorId", "users.role as creatorRole", "users.suspendedUntil", "users.removedAt"])
        .where("courses.id", "=", input.courseId)
        .executeTakeFirst();
      if (!course || course.status !== "published") throw new HttpError(404, "This course isn't available.");
      if (accountState(course) !== "active") throw new HttpError(404, "This course isn't available.");
      if (course.creatorId === actor.id) throw new HttpError(400, "You can't enroll in your own course.");

      await trx.selectFrom("users").select("id").where("id", "=", actor.id).forUpdate().execute();
      const already = await trx
        .selectFrom("courseEnrollments")
        .select("id")
        .where("courseId", "=", course.id)
        .where("studentId", "=", actor.id)
        .executeTakeFirst();
      if (already) throw new HttpError(409, "You're already enrolled in this course.");

      if ((await getBalanceKobo(trx, actor.id)) < course.priceKobo) {
        throw new HttpError(400, "Insufficient Balance, Add Funds to Your Account");
      }

      // admin-created courses: the platform keeps the whole price
      const split = splitClassroomPrice(course.priceKobo);
      const creatorKobo = course.creatorRole === "admin" ? 0 : split.tutorKobo;
      const feeKobo = course.priceKobo - creatorKobo;
      const enrollment = await trx
        .insertInto("courseEnrollments")
        .values({ courseId: course.id, studentId: actor.id, priceKobo: course.priceKobo, creatorKobo, feeKobo })
        .returning("id")
        .executeTakeFirstOrThrow();
      if (course.priceKobo > 0) {
        await trx
          .insertInto("ledgerEntries")
          .values({ userId: actor.id, kind: "course_payment", amountKobo: -course.priceKobo, note: `Course: ${course.title}`.slice(0, 120) })
          .execute();
        if (creatorKobo > 0) {
          await trx
            .insertInto("ledgerEntries")
            .values({ userId: course.creatorId, kind: "course_earning", amountKobo: creatorKobo, note: `Student enrolled in: ${course.title}`.slice(0, 120) })
            .execute();
          // whoever invited this tutor earns 2% of the tutor's earning, paid by Klassroot from its fee
          await payRecruitCommission(trx, { tutorId: course.creatorId, source: "course", enrollmentId: enrollment.id, part: "enrol", earnedKobo: creatorKobo, title: course.title });
        }
      }
      return { creatorId: course.creatorId, creatorKobo, title: course.title, priceKobo: course.priceKobo };
    });

    if (info.creatorKobo > 0) {
      await notify(info.creatorId, {
        type: "course_enrollment",
        title: "New course student",
        body: `${actor.displayName} enrolled in "${info.title}".`,
        link: "/dashboard",
      });
    }
    // a paid enrollment counts as the "first real action" for a referred member
    if (info.priceKobo >= REFERRAL_MIN_DEPOSIT_KOBO) await rewardReferral(actor.id);
    return { ok: true } satisfies OutputType;
  });
}