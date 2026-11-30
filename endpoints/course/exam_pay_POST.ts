import { db } from "../../helpers/db";
import { loadExamContext } from "../../helpers/courseExamAccess";
import { splitClassroomPrice } from "../../helpers/classroomRules";
import { getBalanceKobo } from "../../helpers/getBalanceKobo";
import { HttpError } from "../../helpers/HttpError";
import { payRecruitCommission } from "../../helpers/tutorRecruit";
import { runEndpoint } from "../../helpers/runEndpoint";
import { schema, type OutputType } from "./exam_pay_POST.schema";

// Pays the exam registration fee once per course. The same service fee as on course prices is kept by
// Klassroot; the rest goes to the course creator (admin-created courses: Klassroot keeps it all).
export async function handle(request: Request) {
  return runEndpoint(request, { rule: "any", schema }, async (actor, input) => {
    const ctx = await loadExamContext(input.courseId, actor.id);
    if (!ctx.allLessonsDone) throw new HttpError(400, "Finish all the lessons before registering for the exam.");
    if (ctx.examPaid || ctx.examFeeKobo === 0) return { ok: true } satisfies OutputType;
    await db.transaction().execute(async (trx) => {
      await trx.selectFrom("users").select("id").where("id", "=", actor.id).forUpdate().execute();
      const fresh = await trx.selectFrom("courseEnrollments").select("examPaid").where("id", "=", ctx.enrollmentId).forUpdate().executeTakeFirstOrThrow();
      if (fresh.examPaid) return;
      if ((await getBalanceKobo(trx, actor.id)) < ctx.examFeeKobo) {
        throw new HttpError(400, "Insufficient Balance, Add Funds to Your Account");
      }
      const creatorKobo = ctx.creatorRole === "admin" ? 0 : splitClassroomPrice(ctx.examFeeKobo).tutorKobo;
      await trx
        .insertInto("ledgerEntries")
        .values({ userId: actor.id, kind: "course_payment", amountKobo: -ctx.examFeeKobo, note: `Exam fee: ${ctx.title}`.slice(0, 120) })
        .execute();
      if (creatorKobo > 0) {
        await trx
          .insertInto("ledgerEntries")
          .values({ userId: ctx.creatorId, kind: "course_earning", amountKobo: creatorKobo, note: `Exam fee from a student: ${ctx.title}`.slice(0, 120) })
          .execute();
        await payRecruitCommission(trx, { tutorId: ctx.creatorId, source: "course", enrollmentId: ctx.enrollmentId, part: "exam", earnedKobo: creatorKobo, title: ctx.title });
      }
      await trx
        .updateTable("courseEnrollments")
        .set({ examPaid: true, examCreatorKobo: creatorKobo })
        .where("id", "=", ctx.enrollmentId)
        .execute();
    });
    return { ok: true } satisfies OutputType;
  });
}