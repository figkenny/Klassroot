import { db } from "./db";
import { reviewTutorApplication } from "./reviewTutorApplication";
import { TUTOR_REVIEW_DELAY_MS, TUTOR_REVIEW_LIMIT_MS } from "./tutorRules";

// Backend only. Safety net for the 15-minute promise: if an application is still waiting well after the Tutor Assistant's
// timer should have run (the timer could not be set, or the run was lost), review it now. Used when the applicant opens the
// Teach screen and when an admin opens the applications list.
export async function reviewOverdueApplications(opts: { userId?: number } = {}): Promise<void> {
  // overdue = submitted more than (limit - delay) ago, i.e. about 12 minutes, and still not looked at
  const cutoff = new Date(Date.now() - (TUTOR_REVIEW_LIMIT_MS - TUTOR_REVIEW_DELAY_MS));
  let q = db
    .selectFrom("tutorApplications")
    .select("id")
    .where("status", "=", "pending")
    .where("aiReviewedAt", "is", null)
    .where("updatedAt", "<", cutoff)
    .orderBy("updatedAt", "asc")
    .limit(3);
  if (opts.userId !== undefined) q = q.where("userId", "=", opts.userId);
  const due = await q.execute();
  for (const a of due) {
    try {
      await reviewTutorApplication({ applicationId: a.id });
    } catch (e) {
      console.error("fallback tutor review failed", e);
    }
  }
}
