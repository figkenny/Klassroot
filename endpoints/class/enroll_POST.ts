import { db } from "../../helpers/db";
import { accountState } from "../../helpers/accountStatus";
import { getBalanceKobo } from "../../helpers/getBalanceKobo";
import { HttpError } from "../../helpers/HttpError";
import { notify } from "../../helpers/notify";
import { REFERRAL_MIN_DEPOSIT_KOBO, rewardReferral } from "../../helpers/rewardReferral";
import { splitClassroomPrice } from "../../helpers/classroomRules";
import { kpBalances } from "../../helpers/kpEngine";
import { kpDiscount } from "../../helpers/kpRules";
import { payRecruitCommission } from "../../helpers/tutorRecruit";
import { runEndpoint } from "../../helpers/runEndpoint";
import { schema, type OutputType } from "./enroll_POST.schema";

// Paying for a class: the price is taken from the student's balance and the tutor is credited (minus the
// service fee) in ONE transaction. Prices come from the database, never from the browser.
export async function handle(request: Request) {
  return runEndpoint(request, { rule: "any", schema }, async (actor, input) => {
    if (actor.role === "admin") throw new HttpError(403, "Admin accounts can't enroll in classes.");

    const result = await db.transaction().execute(async (trx) => {
      const cls = await trx
        .selectFrom("classrooms")
        .select(["id", "tutorId", "title", "priceKobo", "capacity", "startsAt", "durationMinutes", "status", "enrollUntil"])
        .where("id", "=", input.classId)
        .forUpdate()
        .executeTakeFirst();
      if (!cls || cls.status !== "published") throw new HttpError(404, "This class isn't available.");
      if (cls.tutorId === actor.id) throw new HttpError(400, "You can't enroll in your own class.");
      const tutor = await trx.selectFrom("users").select(["suspendedUntil", "removedAt"]).where("id", "=", cls.tutorId).executeTakeFirst();
      if (!tutor || accountState(tutor) !== "active") throw new HttpError(404, "This class isn't available.");
      if (cls.enrollUntil && new Date(cls.enrollUntil).getTime() <= Date.now()) {
        throw new HttpError(400, "Enrollment for this class has closed.");
      }
      // lock the student's row so two enrollments can't spend the same balance
      await trx.selectFrom("users").select("id").where("id", "=", actor.id).forUpdate().execute();
      const already = await trx
        .selectFrom("classroomEnrollments")
        .select("id")
        .where("classroomId", "=", cls.id)
        .where("studentId", "=", actor.id)
        .executeTakeFirst();
      if (already) throw new HttpError(409, "You're already enrolled in this class.");

      const taken = await trx
        .selectFrom("classroomEnrollments")
        .select((eb) => eb.fn.countAll<string>().as("n"))
        .where("classroomId", "=", cls.id)
        .executeTakeFirstOrThrow();
      if (cls.capacity > 0 && Number(taken.n) >= cls.capacity) throw new HttpError(409, "This class is full.");

      const split = splitClassroomPrice(cls.priceKobo);
      const { tutorKobo } = split;
      // Klassroot Points can pay part of Klassroot's own fee; the tutor still gets their full share
      let kpUsed = 0;
      let paidKobo = cls.priceKobo;
      if (input.useKp && cls.priceKobo > 0) {
        const kp = await kpBalances(trx, actor.id);
        const d = kpDiscount(kp.available, split.feeKobo);
        kpUsed = d.kpUsed;
        paidKobo = cls.priceKobo - d.discountKobo;
      }
      const feeKobo = paidKobo - tutorKobo;

      const balance = await getBalanceKobo(trx, actor.id);
      if (balance < paidKobo) throw new HttpError(400, "Insufficient Balance, Add Funds to Your Account");

      const enrollment = await trx
        .insertInto("classroomEnrollments")
        .values({ classroomId: cls.id, studentId: actor.id, priceKobo: paidKobo, tutorKobo, feeKobo, kpUsed })
        .returning("id")
        .executeTakeFirstOrThrow();
      if (kpUsed > 0) {
        await trx
          .insertInto("kpLedger")
          .values({ userId: actor.id, kind: "spend", amount: -kpUsed, note: `Class fee discount: ${cls.title}`.slice(0, 120), season: null })
          .execute();
      }
      if (cls.priceKobo > 0) {
        await trx
          .insertInto("ledgerEntries")
          .values([
            {
              userId: actor.id,
              kind: "classroom_payment",
              amountKobo: -paidKobo,
              note: `Class: ${cls.title}`.slice(0, 120),
            },
            {
              userId: cls.tutorId,
              kind: "classroom_earning",
              amountKobo: tutorKobo,
              note: `Student enrolled in: ${cls.title}`.slice(0, 120),
            },
          ])
          .execute();
        // whoever invited this tutor earns 2% of the tutor's earning, paid by Klassroot from its fee
        await payRecruitCommission(trx, { tutorId: cls.tutorId, source: "class", enrollmentId: enrollment.id, part: "enrol", earnedKobo: tutorKobo, title: cls.title });
      }
      return { tutorId: cls.tutorId, title: cls.title, priceKobo: cls.priceKobo };
    });

    await notify(result.tutorId, {
      type: "class_enrollment",
      title: "New student enrolled",
      body: `${actor.displayName} joined "${result.title}".`,
      link: "/dashboard",
    });
    await notify(actor.id, {
      type: "class_enrollment",
      title: "You're enrolled",
      body: `You're in "${result.title}". Open Classes → My classes for the class link.`,
      link: "/dashboard",
    });
    // a paid enrollment counts as the "first real action" for a referred member
    if (result.priceKobo >= REFERRAL_MIN_DEPOSIT_KOBO) await rewardReferral(actor.id);
    return { ok: true } satisfies OutputType;
  });
}