// Money that other people earn when a member pays: tutor-recruiter commission, the one-time referral reward, and Klassroot Points.
import { accountState } from "../helpers/accountStatus";
import { SETTING_TUTOR_RECRUIT_BPS, parseRecruitBps, recruitCommissionKobo } from "../helpers/tutorRecruitRules";
import { KP_KOBO_PER_KP, kpDiscount } from "../helpers/kpRules";
import { C } from "./collections";
import type { Ctx } from "./context";
import type { UserDoc } from "./auth";
import type { Tx } from "./firestore";
import { applyLedger, type LedgerInput } from "./money";
import { notificationWrite } from "./notify";

export const REFERRAL_MIN_DEPOSIT_KOBO = 100000; // a first deposit or paid enrollment must be at least ₦1,000 to qualify

export type RecruitSource = "class" | "course" | "fee";
export type RecruitPart = "enrol" | "exam" | "cert" | "fee";

// Whoever invited a tutor earns a share of every earning of that tutor. The commission is queued INSIDE the same transaction
// that pays the tutor; the caller puts the returned entries into the transaction's single applyLedger call (a wallet must only
// be written once per transaction). Each (source, enrollment, part) pays at most once.
export async function recruitEntries(
  tx: Tx,
  p: { tutorId: number; source: RecruitSource; enrollmentId: number; part: RecruitPart; earnedKobo: number; title: string; bpsOverride?: number }
): Promise<LedgerInput[]> {
  const setting = await tx.get<{ value: string }>(`${C.appSettings}/${SETTING_TUTOR_RECRUIT_BPS}`);
  const programmeBps = parseRecruitBps(setting?.data.value);
  if (programmeBps <= 0) return []; // the admin's switch turns the whole programme off
  const bps = p.bpsOverride ?? programmeBps;
  const amount = recruitCommissionKobo(p.earnedKobo, bps);
  if (amount <= 0) return [];
  const ref = await tx.get<{ referrerId: number }>(`${C.referrals}/${p.tutorId}`);
  if (!ref || ref.data.referrerId === p.tutorId) return [];
  const recruiter = await tx.get<UserDoc>(`${C.users}/${ref.data.referrerId}`);
  if (!recruiter || accountState({ suspendedUntil: recruiter.data.suspendedUntil, removedAt: recruiter.data.removedAt }) === "removed") return [];
  const path = `${C.recruitCommissions}/${p.source}_${p.enrollmentId}_${p.part}`;
  if (await tx.get(path)) return [];
  tx.write({ type: "set", path, mustNotExist: true, data: { recruiterId: recruiter.data.id, tutorId: p.tutorId, source: p.source, enrollmentId: p.enrollmentId, part: p.part, title: p.title.slice(0, 120), earnedKobo: p.earnedKobo, bps, commissionKobo: amount, status: "paid", reversedAt: null, createdAt: new Date() } });
  const out: LedgerInput[] = [{ userId: recruiter.data.id, kind: "referral_reward", amountKobo: amount, note: `Tutor commission: ${p.title}`.slice(0, 120) }];
  // class/course commissions come out of the tutor's own earning; the tutor's one-time platform fee commission is paid from Klassroot's fee
  if (p.source !== "fee") out.push({ userId: p.tutorId, kind: p.source === "class" ? "classroom_earning" : "course_earning", amountKobo: -amount, note: `Recruiter commission: ${p.title}`.slice(0, 120) });
  return out;
}

// Pays the person who invited this member, once, when the member does a "real" first action. Never throws.
export async function rewardReferral(ctx: Ctx, referredId: number, opts: { blockReferrerId?: number | null } = {}): Promise<void> {
  try {
    const setting = await ctx.fs.get<{ value: string }>(`${C.appSettings}/referral_reward_kobo`);
    const reward = Math.max(0, parseInt(setting?.data.value ?? "0", 10) || 0);
    const path = `${C.referrals}/${referredId}`;
    const result = await ctx.fs.transaction(async (tx) => {
      const ref = await tx.get<{ referrerId: number; status: string }>(path);
      if (!ref || ref.data.status !== "pending") return null;
      // someone who applied to be a tutor earns their recruiter the tutor commissions instead of this flat reward
      if (await tx.get(`${C.tutorApplications}/${referredId}`)) return null;
      if (opts.blockReferrerId && opts.blockReferrerId === ref.data.referrerId) return null;
      tx.write({ type: "update", path, data: { status: "rewarded", rewardKobo: reward, rewardedAt: new Date() } });
      if (reward > 0) {
        await applyLedger(tx, [{ userId: ref.data.referrerId, kind: "referral_reward", amountKobo: reward, note: "Referral reward" }]);
        tx.write(notificationWrite(ref.data.referrerId, { type: "referral", title: "Referral reward received", body: "A friend you invited completed their first qualifying action. Your reward is in your balance.", link: "/profile" }));
      }
      return true;
    });
    void result;
  } catch (e) {
    console.error("referral reward failed", e);
  }
}

// Klassroot Points a member can spend now: everything earned minus what is still locked.
export async function kpAvailable(ctx: Ctx, userId: number): Promise<number> {
  const [b, l] = await Promise.all([
    ctx.fs.aggregate(C.kpLedger, { where: [["userId", "==", userId]] }, [{ alias: "v", sumField: "amount" }]),
    ctx.fs.aggregate(C.kpLocks, { where: [["userId", "==", userId], ["unlockAt", ">", new Date()]] }, [{ alias: "v", sumField: "amount" }]),
  ]);
  return Math.max(0, b.v - l.v);
}
export { kpDiscount, KP_KOBO_PER_KP };

// A refunded student: take back the commissions that came from that enrollment. Returns the ledger entries and queues the status changes.
export async function reverseRecruitEntries(tx: Tx, source: RecruitSource, enrollmentId: number): Promise<LedgerInput[]> {
  const rows = await tx.query<{ recruiterId: number; tutorId: number; commissionKobo: number; title: string; status: string }>(C.recruitCommissions, { where: [["source", "==", source], ["enrollmentId", "==", enrollmentId], ["status", "==", "paid"]], limit: 20 });
  const out: LedgerInput[] = [];
  for (const r of rows) {
    tx.write({ type: "update", path: r.path, data: { status: "reversed", reversedAt: new Date() } });
    out.push({ userId: r.data.recruiterId, kind: "refund_clawback", amountKobo: -r.data.commissionKobo, note: `Tutor commission taken back (refund): ${r.data.title}`.slice(0, 120) });
    // the tutor paid this commission out of their earning, so give it back
    if (source !== "fee") out.push({ userId: r.data.tutorId, kind: source === "class" ? "classroom_earning" : "course_earning", amountKobo: r.data.commissionKobo, note: `Recruiter commission returned (refund): ${r.data.title}`.slice(0, 120) });
  }
  return out;
}
