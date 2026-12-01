import { db } from "../../helpers/db";
import { makeReferralCode } from "../../helpers/referralCode";
import { runEndpoint } from "../../helpers/runEndpoint";
import type { OutputType } from "./mine_GET.schema";

export async function handle(request: Request) {
  return runEndpoint(request, { rule: "any" }, async (actor) => {
    const [setting, rows] = await Promise.all([
      db.selectFrom("appSettings").select("value").where("key", "=", "referral_reward_kobo").executeTakeFirst(),
      db
        .selectFrom("referrals")
        .innerJoin("users", "users.id", "referrals.referredId")
        .select(["users.displayName as name", "referrals.status", "referrals.rewardKobo", "referrals.createdAt"])
        .where("referrals.referrerId", "=", actor.id)
        .orderBy("referrals.id", "desc")
        .limit(100)
        .execute(),
    ]);
    return {
      code: makeReferralCode(actor.id),
      rewardKobo: Math.max(0, parseInt(setting?.value ?? "0", 10) || 0),
      items: rows.map((r) => ({
        name: r.name,
        status: r.status === "rewarded" ? ("rewarded" as const) : ("pending" as const),
        rewardKobo: r.rewardKobo,
        createdAt: new Date(r.createdAt).toISOString(),
      })),
      totalEarnedKobo: rows.reduce((s, r) => s + (r.status === "rewarded" ? r.rewardKobo : 0), 0),
    } satisfies OutputType;
  });
}