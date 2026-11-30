import { sql } from "kysely";
import { db } from "../../helpers/db";
import { runEndpoint } from "../../helpers/runEndpoint";
import { tutorStage } from "../../helpers/tutorRules";
import { schema, type OutputType, type RecruitRow } from "./tutor_recruits_GET.schema";

const iso = (d: Date | string | null) => (d ? new Date(d).toISOString() : null);

// Admin: everyone who signed up through a member's invite link, how far each has got on the tutor path, and what
// the Tutor Assistant decided. (The invite link does not record whether it was the tutor link or the student link,
// so "Applied as tutor" is the list of invited members who actually applied.)
export async function handle(request: Request) {
  return runEndpoint(request, { rule: "admin", schema }, async (_actor, input) => {
    const filter = input.filter ?? "applied";
    const rows = await db
      .selectFrom("referrals")
      .innerJoin("users as u", "u.id", "referrals.referredId")
      .innerJoin("users as r", "r.id", "referrals.referrerId")
      .leftJoin("tutorApplications as t", "t.userId", "referrals.referredId")
      .select([
        "u.id as userId",
        "u.displayName as name",
        "u.email",
        "referrals.createdAt as joinedAt",
        "r.displayName as recruiterName",
        "r.email as recruiterEmail",
        "t.status",
        "t.createdAt as appliedAt",
        "t.grandfathered",
        "t.trainingPassedAt",
        "t.feePaidAt",
        "t.aiDecision",
        "t.aiNote",
        "t.aiReviewedAt",
        sql<string>`coalesce((select sum(c.commission_kobo) from tutor_recruit_commissions c where c.tutor_id = referrals.referred_id and c.status = 'paid'), 0)`.as("commission"),
      ])
      .$if(filter === "applied", (qb) => qb.where("t.id", "is not", null))
      .orderBy("referrals.id", "desc")
      .limit(500)
      .execute();

    const mapped: RecruitRow[] = rows.map((r) => {
      const app = r.status ? { status: r.status, grandfathered: r.grandfathered ?? false, trainingPassedAt: r.trainingPassedAt, feePaidAt: r.feePaidAt } : null;
      const assistant: RecruitRow["assistant"] = !r.status
        ? null
        : r.aiDecision === "approved"
          ? "approved"
          : r.aiReviewedAt
            ? "passed_to_admin"
            : "waiting";
      return {
        userId: r.userId,
        name: r.name,
        email: r.email,
        joinedAt: iso(r.joinedAt) as string,
        recruiterName: r.recruiterName,
        recruiterEmail: r.recruiterEmail,
        stage: tutorStage(app),
        appliedAt: iso(r.appliedAt),
        status: r.status,
        assistant,
        assistantNote: r.aiNote,
        trainingPassedAt: iso(r.trainingPassedAt),
        feePaidAt: iso(r.feePaidAt),
        commissionKobo: Number(r.commission),
      };
    });

    // the counts always cover every invited member, whichever list is shown
    const all = filter === "all" ? mapped : null;
    const base =
      all ??
      (await db
        .selectFrom("referrals")
        .leftJoin("tutorApplications as t", "t.userId", "referrals.referredId")
        .select(["t.status", "t.grandfathered", "t.trainingPassedAt", "t.feePaidAt", "t.aiDecision"])
        .execute());
    const counts = { signedUp: base.length, applied: 0, assistantApproved: 0, training: 0, feeDue: 0, active: 0, rejected: 0 };
    for (const b of base) {
      const stage = "stage" in b ? b.stage : tutorStage(b.status ? { status: b.status, grandfathered: b.grandfathered ?? false, trainingPassedAt: b.trainingPassedAt, feePaidAt: b.feePaidAt } : null);
      const status = "stage" in b ? b.status : b.status;
      const ai = "stage" in b ? b.assistant === "approved" : b.aiDecision === "approved";
      if (status) counts.applied++;
      if (ai) counts.assistantApproved++;
      if (stage === "training") counts.training++;
      if (stage === "fee") counts.feeDue++;
      if (stage === "active") counts.active++;
      if (stage === "rejected") counts.rejected++;
    }
    return { rows: mapped, counts, commissionKobo: mapped.reduce((s, r) => s + r.commissionKobo, 0) } satisfies OutputType;
  });
}
