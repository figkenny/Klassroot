import { queueTask } from "@floot/queueTask";
import { db } from "../../helpers/db";
import { TUTOR_REVIEW_DELAY_MS, TUTOR_REVIEW_LIMIT_MS } from "../../helpers/tutorRules";
import { HttpError } from "../../helpers/HttpError";
import { notify } from "../../helpers/notify";
import { runEndpoint } from "../../helpers/runEndpoint";
import { assertCvUploaded } from "../../helpers/tutorAccess";
import type { CvType } from "../../helpers/classroomRules";
import { schema, type OutputType } from "./apply_POST.schema";

export async function handle(request: Request) {
  return runEndpoint(request, { rule: "worker", schema }, async (actor, input) => {
    // the CV is optional; when one is sent it must be this member's own uploaded file
    if (input.cvKey) {
      if (!input.cvKey.startsWith(`cv/${actor.id}/`)) throw new HttpError(403, "Invalid CV file");
      const type = input.cvKey.split(".").pop() as CvType;
      await assertCvUploaded(input.cvKey, type);
    }

    const existing = await db
      .selectFrom("tutorApplications")
      .select(["id", "status", "previouslyRejected"])
      .where("userId", "=", actor.id)
      .executeTakeFirst();
    if (existing?.status === "approved") throw new HttpError(409, "You're already an approved tutor.");

    const values = {
      aiDecision: null,
      aiNote: null,
      aiReviewedAt: null,
      reviewDueAt: new Date(Date.now() + TUTOR_REVIEW_LIMIT_MS),
      // an application that an admin turned down once always goes back to an admin, never to the Assistant alone
      previouslyRejected: existing?.status === "rejected" || existing?.previouslyRejected === true,
      headline: input.headline,
      bio: input.bio,
      subjects: input.subjects,
      experienceYears: input.experienceYears,
      qualifications: input.qualifications || null,
      cvKey: input.cvKey,
      cvName: input.cvKey ? input.cvName || null : null,
      status: "pending",
      adminNote: null,
      reviewedBy: null,
      reviewedAt: null,
      updatedAt: new Date(),
    };
    const saved = await db
      .insertInto("tutorApplications")
      .values({ userId: actor.id, ...values })
      .onConflict((oc) => oc.column("userId").doUpdateSet(values))
      .returning("id")
      .executeTakeFirstOrThrow();

    // The Tutor Assistant looks at it a few minutes from now. If this timer can't be set, the Teach screen (and the admin
    // list) run the same review as soon as the 15 minutes are nearly up, so an application is never left waiting.
    try {
      await queueTask("reviewTutorApplication", { applicationId: saved.id }, { delayMs: TUTOR_REVIEW_DELAY_MS, key: `tutor-review-${saved.id}` });
    } catch (e) {
      console.error("could not schedule the tutor review", e);
    }

    const admins = await db.selectFrom("users").select("id").where("role", "=", "admin").execute();
    for (const a of admins) {
      await notify(a.id, {
        type: "tutor_application",
        title: "New tutor application",
        body: `${actor.displayName} applied to teach: ${input.headline}. The Tutor Assistant will review it within 15 minutes.`,
        link: "/admin",
      });
    }
    return { ok: true } satisfies OutputType;
  });
}