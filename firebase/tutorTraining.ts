// Who may teach, and the tutor onboarding step that follows passing the free training course.
import { HttpError } from "../helpers/HttpError";
import { TUTOR_FEE_KOBO, TUTOR_TRAINING_SETTING, APPOINTMENT_ALPHABET, canTeach } from "../helpers/tutorRules";
import { auditWrite } from "./audit";
import { C } from "./collections";
import type { Ctx } from "./context";
import { notificationWrite } from "./notify";

export type TutorAppDoc = { id: number; userId: number; status: string; grandfathered: boolean; trainingPassedAt: Date | null; feePaidAt: Date | null; feeOverrideKobo: number | null; appointmentCode?: string | null; trainingCertificateCode?: string | null; headline?: string | null };

export async function isApprovedTutor(ctx: Ctx, userId: number): Promise<boolean> {
  const a = await ctx.fs.get<TutorAppDoc>(`${C.tutorApplications}/${userId}`);
  return canTeach(a?.data ?? null);
}
export async function requireApprovedTutor(ctx: Ctx, userId: number) {
  if (!(await isApprovedTutor(ctx, userId))) {
    throw new HttpError(403, "Finish your tutor onboarding first: get approved, pass the free Introduction to Desktop Publishing exam, then pay the one-time platform fee. Open Classes, then Teach.");
  }
}
export async function getTrainingCourseId(ctx: Ctx): Promise<number | null> {
  const id = Number((await ctx.fs.get<{ value: string }>(`${C.appSettings}/${TUTOR_TRAINING_SETTING}`))?.data.value);
  return Number.isInteger(id) && id > 0 ? id : null;
}
export { APPOINTMENT_ALPHABET };

// Called after the tutor passes the training course exam (and again, harmlessly, whenever the Teach screen loads).
// If the tutor holds the free course's certificate, records it. Safe to call many times.
export async function completeTutorTraining(ctx: Ctx, userId: number): Promise<boolean> {
  const courseId = await getTrainingCourseId(ctx);
  if (!courseId) return false;
  const path = `${C.tutorApplications}/${userId}`;
  const cert = (await ctx.fs.query<{ code: string }>(C.certificates, { where: [["studentId", "==", userId], ["courseId", "==", courseId]], limit: 1 }))[0];
  if (!cert) return false;
  const app = await ctx.fs.transaction(async (tx) => {
    const a = await tx.get<TutorAppDoc>(path);
    if (!a || a.data.status !== "approved" || a.data.grandfathered || a.data.trainingPassedAt) return null;
    tx.write({ type: "update", path, data: { trainingPassedAt: new Date(), trainingCertificateCode: cert.data.code } });
    tx.write(auditWrite({ actorId: 0, action: "tutor.training_passed", targetType: "tutor_application", targetId: a.data.id, detail: `user ${userId}` }));
    const fee = a.data.feeOverrideKobo;
    tx.write(notificationWrite(userId, {
      type: "tutor_training",
      title: "You passed the course",
      body: fee === 0
        ? "Congratulations, your course certificate is ready. Your platform fee has been waived: open Classes, then Teach, to get your appointment letter and start teaching."
        : `Congratulations, your course certificate is ready. To get your appointment letter and start teaching, pay the one-time ₦${((fee ?? TUTOR_FEE_KOBO) / 100).toLocaleString("en-NG")} platform fee. Open Classes, then Teach.`,
      link: "/dashboard",
    }));
    return a.data;
  });
  return !!app;
}
