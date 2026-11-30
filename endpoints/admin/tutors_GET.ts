import { db } from "../../helpers/db";
import { accountState } from "../../helpers/accountStatus";
import { runEndpoint } from "../../helpers/runEndpoint";
import { signedPrivateUrl } from "../../helpers/tutorAccess";
import { reviewOverdueApplications } from "../../helpers/tutorReviewFallback";
import { tutorStage } from "../../helpers/tutorRules";
import type { OutputType } from "./tutors_GET.schema";

export async function handle(request: Request) {
  return runEndpoint(request, { rule: "admin" }, async () => {
    await reviewOverdueApplications(); // 15-minute safety net: the Tutor Assistant reviews anything still waiting
    const rows = await db
      .selectFrom("tutorApplications")
      .innerJoin("users", "users.id", "tutorApplications.userId")
      .select([
        "tutorApplications.id",
        "tutorApplications.userId",
        "users.suspendedUntil",
        "users.removedAt",
        "users.displayName as userName",
        "users.email as userEmail",
        "tutorApplications.headline",
        "tutorApplications.bio",
        "tutorApplications.subjects",
        "tutorApplications.experienceYears",
        "tutorApplications.qualifications",
        "tutorApplications.cvName",
        "tutorApplications.cvKey",
        "tutorApplications.status",
        "tutorApplications.adminNote",
        "tutorApplications.createdAt",
        "tutorApplications.aiReviewedAt",
        "tutorApplications.aiDecision",
        "tutorApplications.aiNote",
        "tutorApplications.grandfathered",
        "tutorApplications.trainingPassedAt",
        "tutorApplications.feePaidAt",
        "tutorApplications.feeOverrideKobo",
      ])
      .orderBy("tutorApplications.status", "desc") // pending first
      .orderBy("tutorApplications.id", "desc")
      .limit(100)
      .execute();
    const urls = await Promise.all(rows.map((r) => (r.cvKey ? signedPrivateUrl(r.cvKey) : Promise.resolve(null))));
    return {
      items: rows.map(({ cvKey, aiReviewedAt, aiDecision, aiNote, grandfathered, trainingPassedAt, feePaidAt, feeOverrideKobo, suspendedUntil, removedAt, ...r }, i) => ({
        ...r,
        feeOverrideKobo,
        accountState: accountState({ suspendedUntil, removedAt }),
        suspendedUntil: suspendedUntil ? new Date(suspendedUntil).toISOString() : null,
        stage: tutorStage({ status: r.status, grandfathered, trainingPassedAt, feePaidAt }),
        grandfathered,
        trainingPassedAt: trainingPassedAt ? new Date(trainingPassedAt).toISOString() : null,
        feePaidAt: feePaidAt ? new Date(feePaidAt).toISOString() : null,
        reviewedByAssistant: aiReviewedAt !== null,
        assistantDecision: aiDecision,
        assistantNote: aiNote,
        qualifications: r.qualifications ?? "",
        cvName: cvKey ? r.cvName ?? "CV" : "", // "" = applied without a CV
        cvUrl: urls[i],
        status: r.status === "approved" || r.status === "rejected" ? r.status : ("pending" as const),
        createdAt: new Date(r.createdAt).toISOString(),
      })),
    } satisfies OutputType;
  });
}