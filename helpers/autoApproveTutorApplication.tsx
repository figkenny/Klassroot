import { queueTask } from "@floot/queueTask";
import { sql } from "kysely";
import { db } from "./db";
import { logAudit } from "./logAudit";
import { notify } from "./notify";
import { TUTOR_ADMIN_WAIT_MS } from "./tutorRules";

// Backend only. When the Tutor Assistant passes an application to the admins and no admin has been online for 15 minutes,
// the application is approved on the admin's behalf so the tutor can move to the next stage (the free course). Admins are
// told straight away, so they see it the moment they come online. An application that an admin turned down before is never
// approved this way: it always waits for an admin.

async function adminActiveWithin(ms: number): Promise<boolean> {
  const row = await db
    .selectFrom("sessions")
    .innerJoin("users", "users.id", "sessions.userId")
    .select(sql<Date | null>`max(sessions.last_accessed)`.as("seen"))
    .where("users.role", "=", "admin")
    .executeTakeFirst();
  return !!row?.seen && Date.now() - new Date(row.seen).getTime() <= ms;
}

export async function autoApproveTutorApplication(payload: { applicationId: number }): Promise<void> {
  const app = await db
    .selectFrom("tutorApplications")
    .innerJoin("users", "users.id", "tutorApplications.userId")
    .select([
      "tutorApplications.id",
      "tutorApplications.userId",
      "tutorApplications.status",
      "tutorApplications.aiDecision",
      "tutorApplications.previouslyRejected",
      "users.displayName",
    ])
    .where("tutorApplications.id", "=", payload.applicationId)
    .executeTakeFirst();
  if (!app || app.status !== "pending" || app.aiDecision !== "escalated" || app.previouslyRejected) return;

  // an admin is around: leave it to them, and look again later in case they do not get to it
  if (await adminActiveWithin(TUTOR_ADMIN_WAIT_MS)) {
    try {
      await queueTask("autoApproveTutorApplication", { applicationId: app.id }, { delayMs: TUTOR_ADMIN_WAIT_MS, key: `tutor-auto-${app.id}-${Date.now()}` });
    } catch (e) {
      console.error("could not reschedule the tutor auto-approval", e);
    }
    return;
  }

  const done = await db.transaction().execute(async (trx) => {
    const fresh = await trx.selectFrom("tutorApplications").select(["status", "aiDecision"]).where("id", "=", app.id).forUpdate().executeTakeFirst();
    if (!fresh || fresh.status !== "pending" || fresh.aiDecision !== "escalated") return false;
    await trx
      .updateTable("tutorApplications")
      .set({
        status: "approved",
        adminNote: "Approved automatically on behalf of the admin because no admin was online for 15 minutes.",
        reviewedAt: new Date(),
        reviewedBy: null,
      })
      .where("id", "=", app.id)
      .execute();
    await logAudit(trx, {
      actorId: null,
      action: "tutor.auto_approved",
      targetType: "tutor_application",
      targetId: app.id,
      detail: `user ${app.userId}: no admin online for 15 minutes`,
    });
    return true;
  });
  if (!done) return;

  await notify(app.userId, {
    type: "tutor_decision",
    title: "You're approved to teach",
    body: "Congratulations! Next, take the free Introduction to Desktop Publishing course and pass its exam. Open Classes, then Teach, to begin.",
    link: "/dashboard",
  });
  const admins = await db.selectFrom("users").select("id").where("role", "=", "admin").execute();
  for (const a of admins) {
    await notify(a.id, {
      type: "tutor_application",
      title: "A tutor was approved on your behalf",
      body: `${app.displayName}'s application waited 15 minutes with no admin online, so it was approved for you. You can review it in Tutors.`,
      link: "/admin",
    });
  }
}

// Safety net used when the tutor opens the Teach screen: if the 15-minute timer did not run, do it now.
export async function autoApproveOverdueApplications(userId: number): Promise<void> {
  const cutoff = new Date(Date.now() - TUTOR_ADMIN_WAIT_MS);
  const due = await db
    .selectFrom("tutorApplications")
    .select("id")
    .where("userId", "=", userId)
    .where("status", "=", "pending")
    .where("aiDecision", "=", "escalated")
    .where("previouslyRejected", "=", false)
    .where("aiReviewedAt", "<", cutoff)
    .execute();
  for (const a of due) {
    try {
      await autoApproveTutorApplication({ applicationId: a.id });
    } catch (e) {
      console.error("fallback tutor auto-approval failed", e);
    }
  }
}
