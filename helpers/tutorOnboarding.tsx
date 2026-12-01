import { randomInt } from "crypto";
import type { Kysely, Transaction } from "kysely";
import { db } from "./db";
import type { DB } from "./schema";
import { getBalanceKobo } from "./getBalanceKobo";
import { HttpError } from "./HttpError";
import { logAudit } from "./logAudit";
import { notify } from "./notify";
import { APPOINTMENT_ALPHABET, TUTOR_FEE_KOBO, TUTOR_TRAINING_SETTING } from "./tutorRules";
import { payRecruitCommission } from "./tutorRecruit";
import { TUTOR_FEE_COMMISSION_BPS } from "./tutorRecruitRules";

// Backend only.
export async function getTrainingCourseId(conn: Pick<Kysely<DB>, "selectFrom"> = db): Promise<number | null> {
  const row = await conn.selectFrom("appSettings").select("value").where("key", "=", TUTOR_TRAINING_SETTING).executeTakeFirst();
  const id = Number(row?.value);
  return Number.isInteger(id) && id > 0 ? id : null;
}

export const newAppointmentCode = (): string => {
  const part = () => Array.from({ length: 4 }, () => APPOINTMENT_ALPHABET[randomInt(APPOINTMENT_ALPHABET.length)]).join("");
  return `KLR-TA-${part()}-${part()}`;
};

// Called after the tutor passes the training course exam (and again, harmlessly, whenever the Teach screen loads).
// If the tutor holds the free course's certificate, records it and issues the appointment letter. Safe to call many times.
export async function completeTutorTraining(userId: number): Promise<boolean> {
  const app = await db
    .selectFrom("tutorApplications")
    .select(["id", "status", "grandfathered", "trainingPassedAt", "feeOverrideKobo"])
    .where("userId", "=", userId)
    .executeTakeFirst();
  if (!app || app.status !== "approved" || app.grandfathered || app.trainingPassedAt) return false;
  const courseId = await getTrainingCourseId();
  if (!courseId) return false;
  const cert = await db
    .selectFrom("certificates")
    .select("code")
    .where("studentId", "=", userId)
    .where("courseId", "=", courseId)
    .orderBy("id", "asc")
    .executeTakeFirst();
  if (!cert) return false;

  let issued = false;
  for (let i = 0; i < 5 && !issued; i++) {
    try {
      const r = await db
        .updateTable("tutorApplications")
        .set({
          trainingPassedAt: new Date(),
          trainingCertificateCode: cert.code,
        })
        .where("id", "=", app.id)
        .where("trainingPassedAt", "is", null)
        .where("status", "=", "approved")
        .returning("id")
        .executeTakeFirst();
      if (!r) return false; // someone else (another request) already issued it
      issued = true;
    } catch (e) {
      console.error("appointment code clash, retrying", e);
    }
  }
  if (!issued) return false;
  await db.insertInto("auditLogs").values({ actorId: null, action: "tutor.training_passed", targetType: "tutor_application", targetId: String(app.id), detail: `user ${userId}` }).execute();
  await notify(userId, {
    type: "tutor_training",
    title: "You passed the course",
    body:
      app.feeOverrideKobo === 0
        ? "Congratulations, your course certificate is ready. Your platform fee has been waived: open Classes, then Teach, to get your appointment letter and start teaching."
        : `Congratulations, your course certificate is ready. To get your appointment letter and start teaching, pay the one-time ₦${((app.feeOverrideKobo ?? TUTOR_FEE_KOBO) / 100).toLocaleString("en-NG")} platform fee. Open Classes, then Teach.`,
    link: "/dashboard",
  });
  return true;
}

// Takes the one-time platform fee from the tutor's wallet. Runs inside the caller's transaction.
export async function payTutorFee(
  trx: Transaction<DB>,
  userId: number
): Promise<{ feeKobo: number; recruit: { recruiterId: number; commissionKobo: number } | null }> {
  await trx.selectFrom("users").select("id").where("id", "=", userId).forUpdate().execute();
  const app = await trx
    .selectFrom("tutorApplications")
    .select(["id", "status", "grandfathered", "trainingPassedAt", "feePaidAt", "feeOverrideKobo"])
    .where("userId", "=", userId)
    .forUpdate()
    .executeTakeFirst();
  if (!app || app.status !== "approved") throw new HttpError(403, "Your tutor application isn't approved yet.");
  if (app.grandfathered) throw new HttpError(409, "You are already a certified tutor. No fee is due.");
  if (!app.trainingPassedAt) throw new HttpError(400, "Pass the Introduction to Desktop Publishing exam first.");
  if (app.feePaidAt) throw new HttpError(409, "You've already paid the platform fee.");
  // an admin can set this tutor's fee (₦0 waives it); the tutor still has to pass the course first
  const feeKobo = app.feeOverrideKobo ?? TUTOR_FEE_KOBO;
  if (feeKobo > 0) {
    if ((await getBalanceKobo(trx, userId)) < feeKobo) throw new HttpError(400, "Insufficient Balance, Add Funds to Your Account");
    await trx
      .insertInto("ledgerEntries")
      .values({ userId, kind: "tutor_fee", amountKobo: -feeKobo, note: "Tutor platform fee" })
      .execute();
  }
  let recruit: { recruiterId: number; commissionKobo: number } | null = null;
  // the appointment letter is issued when the fee is paid
  const hasLetter = await trx.selectFrom("tutorApplications").select("appointmentCode").where("id", "=", app.id).executeTakeFirst();
  let code = hasLetter?.appointmentCode ?? null;
  while (!code) {
    const candidate = newAppointmentCode();
    const clash = await trx.selectFrom("tutorApplications").select("id").where("appointmentCode", "=", candidate).executeTakeFirst();
    if (!clash) code = candidate;
  }
  const now = new Date();
  await trx
    .updateTable("tutorApplications")
    .set({ feePaidAt: now, feeKobo, appointmentCode: code, appointmentIssuedAt: now })
    .where("id", "=", app.id)
    .execute();
  await logAudit(trx, { actorId: userId, action: feeKobo === 0 ? "tutor.fee_waived" : "tutor.fee_paid", targetType: "tutor_application", targetId: app.id, detail: `${feeKobo} kobo` });
  // whoever invited this tutor earns 10% of the fee, paid by Klassroot out of the fee (the tutor still pays the full fee)
  if (feeKobo > 0) {
    recruit = await payRecruitCommission(trx, {
      tutorId: userId,
      source: "fee",
      enrollmentId: app.id,
      part: "fee",
      earnedKobo: feeKobo,
      title: "Tutor platform fee",
      bpsOverride: TUTOR_FEE_COMMISSION_BPS,
    });
  }
  return { feeKobo, recruit };
}
