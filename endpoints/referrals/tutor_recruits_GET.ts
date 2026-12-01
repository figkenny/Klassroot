import { sql } from "kysely";
import { db } from "../../helpers/db";
import { makeReferralCode } from "../../helpers/referralCode";
import { runEndpoint } from "../../helpers/runEndpoint";
import { getRecruitBps } from "../../helpers/tutorRecruit";
import type { OutputType } from "./tutor_recruits_GET.schema";

// The people the member invited, how far each has got as a tutor, and the 2% commission each has earned them.
export async function handle(request: Request) {
  return runEndpoint(request, { rule: "any" }, async (actor) => {
    const rows = await db
      .selectFrom("referrals")
      .innerJoin("users", "users.id", "referrals.referredId")
      .leftJoin("tutorApplications", "tutorApplications.userId", "referrals.referredId")
      .select([
        "referrals.referredId",
        "users.displayName as name",
        "referrals.createdAt",
        "tutorApplications.status as appStatus",
        "tutorApplications.grandfathered",
        sql<string>`coalesce((select sum(c.commission_kobo) from tutor_recruit_commissions c where c.recruiter_id = ${actor.id} and c.tutor_id = referrals.referred_id and c.status = 'paid'), 0)`.as("commission"),
        sql<string>`(select count(*) from tutor_recruit_commissions c where c.recruiter_id = ${actor.id} and c.tutor_id = referrals.referred_id and c.status = 'paid')`.as("sales"),
      ])
      .where("referrals.referrerId", "=", actor.id)
      .orderBy("referrals.id", "desc")
      .limit(200)
      .execute();

    const items = rows.map((r) => {
      const approved = r.appStatus === "approved" || (r.grandfathered ?? false);
      return {
        name: r.name,
        stage: approved ? ("tutor" as const) : r.appStatus ? ("applied" as const) : ("member" as const),
        commissionKobo: Number(r.commission),
        sales: Number(r.sales),
        joinedAt: new Date(r.createdAt).toISOString(),
      };
    });
    // tutors first, then the ones who have applied, then everyone else
    const rank = { tutor: 0, applied: 1, member: 2 } as const;
    items.sort((a, b) => rank[a.stage] - rank[b.stage] || b.commissionKobo - a.commissionKobo);
    return {
      code: makeReferralCode(actor.id),
      bps: await getRecruitBps(db),
      totalKobo: items.reduce((s, i) => s + i.commissionKobo, 0),
      items,
    } satisfies OutputType;
  });
}
