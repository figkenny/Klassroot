import { db } from "./db";
import { notify } from "./notify";

export const REFERRAL_MIN_DEPOSIT_KOBO = 100000; // an employer's first deposit must be at least ₦1,000 to qualify

// Backend only. Called when someone does a "real" first action (first approved task, or first
// confirmed deposit). Pays the referrer once, and only the amount the admin has configured
// (0 = programme switched off). Never throws.
export async function rewardReferral(
  referredId: number,
  opts: { blockReferrerId?: number | null } = {}
): Promise<void> {
  try {
    const setting = await db
      .selectFrom("appSettings")
      .select("value")
      .where("key", "=", "referral_reward_kobo")
      .executeTakeFirst();
    const reward = Math.max(0, parseInt(setting?.value ?? "0", 10) || 0);

    const result = await db.transaction().execute(async (trx) => {
      const ref = await trx
        .selectFrom("referrals")
        .select(["id", "referrerId", "status"])
        .where("referredId", "=", referredId)
        .forUpdate()
        .executeTakeFirst();
      if (!ref || ref.status !== "pending") return null;
      // the flat reward is for recruiting students; someone who applied to be a tutor earns their recruiter the tutor commissions instead
      const isTutor = await trx.selectFrom("tutorApplications").select("id").where("userId", "=", referredId).executeTakeFirst();
      if (isTutor) return null;
      // Anti-farming: the task that qualified the friend must not belong to the referrer
      if (opts.blockReferrerId && opts.blockReferrerId === ref.referrerId) return null;

      await trx
        .updateTable("referrals")
        .set({ status: "rewarded", rewardKobo: reward, rewardedAt: new Date() })
        .where("id", "=", ref.id)
        .execute();
      if (reward > 0) {
        await trx
          .insertInto("ledgerEntries")
          .values({ userId: ref.referrerId, kind: "referral_reward", amountKobo: reward, note: "Referral reward" })
          .execute();
      }
      return { referrerId: ref.referrerId, reward };
    });

    if (result && result.reward > 0) {
      await notify(result.referrerId, {
        type: "referral",
        title: "Referral reward received",
        body: "A friend you invited completed their first qualifying action. Your reward is in your balance.",
        link: "/profile",
      });
    }
  } catch (e) {
    console.error("referral reward failed", e);
  }
}