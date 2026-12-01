import { db } from "../../helpers/db";
import { loadExamContext } from "../../helpers/courseExamAccess";
import { splitClassroomPrice } from "../../helpers/classroomRules";
import { getBalanceKobo } from "../../helpers/getBalanceKobo";
import { HttpError } from "../../helpers/HttpError";
import { payRecruitCommission } from "../../helpers/tutorRecruit";
import { runEndpoint } from "../../helpers/runEndpoint";
import { schema, type OutputType } from "./certificate_pay_POST.schema";

// Unlocks (pays for) a certificate that has already been earned by passing the exam.
export async function handle(request: Request) {
  return runEndpoint(request, { rule: "any", schema }, async (actor, input) => {
    const ctx = await loadExamContext(input.courseId, actor.id);
    const cert = await db.selectFrom("certificates").select("code").where("enrollmentId", "=", ctx.enrollmentId).executeTakeFirst();
    if (!cert) throw new HttpError(400, "Pass the exam first to earn your certificate.");
    if (ctx.certificatePaid || ctx.certificateFeeKobo === 0) return { code: cert.code } satisfies OutputType;
    await db.transaction().execute(async (trx) => {
      await trx.selectFrom("users").select("id").where("id", "=", actor.id).forUpdate().execute();
      const fresh = await trx.selectFrom("courseEnrollments").select("certificatePaid").where("id", "=", ctx.enrollmentId).forUpdate().executeTakeFirstOrThrow();
      if (fresh.certificatePaid) return;
      if ((await getBalanceKobo(trx, actor.id)) < ctx.certificateFeeKobo) {
        throw new HttpError(400, "Insufficient Balance, Add Funds to Your Account");
      }
      const creatorKobo = ctx.creatorRole === "admin" ? 0 : splitClassroomPrice(ctx.certificateFeeKobo).tutorKobo;
      await trx
        .insertInto("ledgerEntries")
        .values({ userId: actor.id, kind: "course_payment", amountKobo: -ctx.certificateFeeKobo, note: `Certificate: ${ctx.title}`.slice(0, 120) })
        .execute();
      if (creatorKobo > 0) {
        await trx
          .insertInto("ledgerEntries")
          .values({ userId: ctx.creatorId, kind: "course_earning", amountKobo: creatorKobo, note: `Certificate fee from a student: ${ctx.title}`.slice(0, 120) })
          .execute();
        await payRecruitCommission(trx, { tutorId: ctx.creatorId, source: "course", enrollmentId: ctx.enrollmentId, part: "cert", earnedKobo: creatorKobo, title: ctx.title });
      }
      await trx
        .updateTable("courseEnrollments")
        .set({ certificatePaid: true, certCreatorKobo: creatorKobo })
        .where("id", "=", ctx.enrollmentId)
        .execute();
    });
    return { code: cert.code } satisfies OutputType;
  });
}