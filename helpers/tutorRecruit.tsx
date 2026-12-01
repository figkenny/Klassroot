import type { Kysely } from "kysely";
import type { DB } from "./schema";
import { accountState } from "./accountStatus";
import { SETTING_TUTOR_RECRUIT_BPS, parseRecruitBps, recruitCommissionKobo } from "./tutorRecruitRules";

// The percentage the admin has set (in basis points; 200 = 2%). 0 means the programme is switched off.
export async function getRecruitBps(db: Kysely<DB>): Promise<number> {
  const row = await db.selectFrom("appSettings").select("value").where("key", "=", SETTING_TUTOR_RECRUIT_BPS).executeTakeFirst();
  return parseRecruitBps(row?.value);
}

// Backend only. Pays the person who invited a tutor 2% of each earning of that tutor, for life. Runs inside the
// same transaction that credits the tutor, so the two can never get out of step. Safe to call twice for the same
// earning: each (source, enrollment, part) can only ever pay once. Never blocks the tutor's own payment.
// "fee" is the tutor's one-time platform fee (enrollmentId is then the tutor application's id).
export type RecruitSource = "class" | "course" | "fee";
export type RecruitPart = "enrol" | "exam" | "cert" | "fee";

export async function payRecruitCommission(
  trx: Kysely<DB>,
  p: { tutorId: number; source: RecruitSource; enrollmentId: number; part: RecruitPart; earnedKobo: number; title: string; bpsOverride?: number }
): Promise<{ recruiterId: number; commissionKobo: number } | null> {
  const programmeBps = await getRecruitBps(trx);
  // the admin's switch (0%) turns the whole recruiting programme off, including the fee commission
  if (programmeBps <= 0) return null;
  const bps = p.bpsOverride ?? programmeBps;
  const amount = recruitCommissionKobo(p.earnedKobo, bps);
  if (amount <= 0) return null;
  const ref = await trx.selectFrom("referrals").select("referrerId").where("referredId", "=", p.tutorId).executeTakeFirst();
  if (!ref || ref.referrerId === p.tutorId) return null;
  const recruiter = await trx
    .selectFrom("users")
    .select(["id", "suspendedUntil", "removedAt"])
    .where("id", "=", ref.referrerId)
    .executeTakeFirst();
  if (!recruiter || accountState(recruiter) === "removed") return null;

  const inserted = await trx
    .insertInto("tutorRecruitCommissions")
    .values({
      recruiterId: recruiter.id,
      tutorId: p.tutorId,
      source: p.source,
      enrollmentId: p.enrollmentId,
      part: p.part,
      title: p.title.slice(0, 120),
      earnedKobo: p.earnedKobo,
      bps,
      commissionKobo: amount,
    })
    .onConflict((oc) => oc.columns(["source", "enrollmentId", "part"]).doNothing())
    .returning("id")
    .executeTakeFirst();
  if (!inserted) return null;
  await trx
    .insertInto("ledgerEntries")
    .values({ userId: recruiter.id, kind: "referral_reward", amountKobo: amount, note: `Tutor commission: ${p.title}`.slice(0, 120) })
    .execute();
  // class/course commissions come out of the tutor's own earning (Klassroot's fee is untouched);
  // the one-time tutor platform fee commission is paid from Klassroot's fee instead
  if (p.source !== "fee") {
    await trx
      .insertInto("ledgerEntries")
      .values({
        userId: p.tutorId,
        kind: p.source === "class" ? "classroom_earning" : "course_earning",
        amountKobo: -amount,
        note: `Recruiter commission: ${p.title}`.slice(0, 120),
      })
      .execute();
  }
  return { recruiterId: recruiter.id, commissionKobo: amount };
}

// A refunded student: take back the commissions that came from that enrolment (call before the enrolment is deleted).
export async function reverseRecruitCommissions(trx: Kysely<DB>, source: RecruitSource, enrollmentId: number): Promise<void> {
  const rows = await trx
    .selectFrom("tutorRecruitCommissions")
    .select(["id", "recruiterId", "tutorId", "commissionKobo", "title"])
    .where("source", "=", source)
    .where("enrollmentId", "=", enrollmentId)
    .where("status", "=", "paid")
    .forUpdate()
    .execute();
  for (const r of rows) {
    await trx.updateTable("tutorRecruitCommissions").set({ status: "reversed", reversedAt: new Date() }).where("id", "=", r.id).execute();
    await trx
      .insertInto("ledgerEntries")
      .values({ userId: r.recruiterId, kind: "refund_clawback", amountKobo: -r.commissionKobo, note: `Tutor commission taken back (refund): ${r.title}`.slice(0, 120) })
      .execute();
    // the tutor paid this commission out of their earning, so give it back
    if (source !== "fee") {
      await trx
        .insertInto("ledgerEntries")
        .values({
          userId: r.tutorId,
          kind: source === "class" ? "classroom_earning" : "course_earning",
          amountKobo: r.commissionKobo,
          note: `Recruiter commission returned (refund): ${r.title}`.slice(0, 120),
        })
        .execute();
    }
  }
}
