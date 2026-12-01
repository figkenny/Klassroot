import { autoApproveOverdueApplications } from "../../helpers/autoApproveTutorApplication";
import { db } from "../../helpers/db";
import { getBalanceKobo } from "../../helpers/getBalanceKobo";
import { runEndpoint } from "../../helpers/runEndpoint";
import { completeTutorTraining, getTrainingCourseId } from "../../helpers/tutorOnboarding";
import { reviewOverdueApplications } from "../../helpers/tutorReviewFallback";
import { TUTOR_FEE_KOBO, canTeach, tutorStage } from "../../helpers/tutorRules";
import type { OutputType } from "./status_GET.schema";

export async function handle(request: Request) {
  return runEndpoint(request, { rule: "any" }, async (actor) => {
    const eligible = actor.accountType === "worker" && actor.role !== "admin";
    const first = await db.selectFrom("tutorApplications").selectAll().where("userId", "=", actor.id).executeTakeFirst();
    if (first?.status === "pending") {
      await reviewOverdueApplications({ userId: actor.id }); // 15-minute safety net
      await autoApproveOverdueApplications(actor.id); // no admin online for 15 minutes: approve on the admin's behalf
    }
    if (first?.status === "approved") await completeTutorTraining(actor.id); // picks up a passed exam if it was missed
    const app = first ? await db.selectFrom("tutorApplications").selectAll().where("userId", "=", actor.id).executeTakeFirst() : undefined;

    const balanceKobo = await getBalanceKobo(db, actor.id);
    const noFee = { amountKobo: TUTOR_FEE_KOBO, paid: false, paidAt: null };
    if (!app) {
      return {
        eligible, status: "none", adminNote: null, application: null,
        stage: "none", canTeach: false, reviewedByAssistant: false, reviewNote: null, reviewDueAt: null,
        training: null, appointment: null, fee: noFee, balanceKobo,
      } satisfies OutputType;
    }

    const stage = tutorStage(app);
    let training: OutputType["training"] = null;
    if (app.status === "approved" && !app.grandfathered) {
      const courseId = await getTrainingCourseId();
      const enrolled = courseId
        ? !!(await db.selectFrom("courseEnrollments").select("id").where("courseId", "=", courseId).where("studentId", "=", actor.id).executeTakeFirst())
        : false;
      training = { courseId, enrolled, passed: !!app.trainingPassedAt, certificateCode: app.trainingCertificateCode };
    }
    return {
      eligible,
      status: app.status === "approved" || app.status === "rejected" ? app.status : "pending",
      adminNote: app.adminNote,
      application: {
        headline: app.headline,
        bio: app.bio,
        subjects: app.subjects,
        experienceYears: app.experienceYears,
        qualifications: app.qualifications ?? "",
        cvName: app.cvName ?? "",
      },
      stage,
      canTeach: canTeach(app),
      reviewedByAssistant: app.aiReviewedAt !== null,
      reviewNote: app.aiNote,
      reviewDueAt: app.reviewDueAt ? new Date(app.reviewDueAt).toISOString() : null,
      training,
      // the appointment letter is only shown once the platform fee is paid
      appointment: app.appointmentCode && app.appointmentIssuedAt && app.feePaidAt ? { code: app.appointmentCode, issuedAt: new Date(app.appointmentIssuedAt).toISOString() } : null,
      fee: app.grandfathered
        ? { amountKobo: 0, paid: true, paidAt: null }
        : { amountKobo: app.feeKobo ?? app.feeOverrideKobo ?? TUTOR_FEE_KOBO, paid: !!app.feePaidAt, paidAt: app.feePaidAt ? new Date(app.feePaidAt).toISOString() : null },
      balanceKobo,
    } satisfies OutputType;
  });
}
