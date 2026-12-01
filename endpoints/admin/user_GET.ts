import { sql } from "kysely";
import { db } from "../../helpers/db";
import { accountState } from "../../helpers/accountStatus";
import { getBalanceKobo } from "../../helpers/getBalanceKobo";
import { getUserStats } from "../../helpers/getUserStats";
import { getWithdrawableKobo } from "../../helpers/getWithdrawableKobo";
import { HttpError } from "../../helpers/HttpError";
import { runEndpoint } from "../../helpers/runEndpoint";
import { schema, type OutputType } from "./user_GET.schema";

// One member's details: account, profile, money, activity and their latest transactions. Admin only, read only.
// Passwords and sign-in secrets are never included.
export async function handle(request: Request) {
  return runEndpoint(request, { rule: "admin", schema }, async (_actor, input) => {
    const u = await db.selectFrom("users").selectAll().where("id", "=", input.id).executeTakeFirst();
    if (!u) throw new HttpError(404, "Member not found");

    const count = async (table: string, col: string, extra = "") =>
      (await sql<{ n: number }>`select count(*)::int as n from ${sql.raw(table)} where ${sql.raw(col)} = ${u.id} ${sql.raw(extra)}`.execute(db)).rows[0]?.n ?? 0;

    const [profile, balance, w, stats, tutor, agent, seen, recent, sums, pending] = await Promise.all([
      db.selectFrom("userProfiles").selectAll().where("userId", "=", u.id).executeTakeFirst(),
      getBalanceKobo(db, u.id),
      getWithdrawableKobo(db, u.id),
      getUserStats(u.id),
      db.selectFrom("tutorApplications").select("status").where("userId", "=", u.id).executeTakeFirst(),
      db.selectFrom("supportAgents").select("userId").where("userId", "=", u.id).executeTakeFirst(),
      db.selectFrom("sessions").select(sql<Date | null>`max(last_accessed)`.as("seen")).where("userId", "=", u.id).executeTakeFirst(),
      db.selectFrom("ledgerEntries").select(["id", "kind", "amountKobo", "note", "createdAt"]).where("userId", "=", u.id).orderBy("id", "desc").limit(10).execute(),
      db
        .selectFrom("ledgerEntries")
        .select([
          sql<number>`coalesce(sum(amount_kobo) filter (where kind = 'deposit'), 0)::int`.as("deposited"),
          sql<number>`coalesce(sum(amount_kobo) filter (where kind = 'withdrawal'), 0)::int`.as("withdrawn"),
        ])
        .where("userId", "=", u.id)
        .executeTakeFirstOrThrow(),
      db.selectFrom("withdrawals").select(sql<number>`coalesce(sum(amount_kobo), 0)::int`.as("n")).where("userId", "=", u.id).where("status", "=", "pending").executeTakeFirstOrThrow(),
    ]);

    const [classesJoined, classesTaught, coursesEnrolled, coursesCreated, quizEntries, complaints, referrals] = await Promise.all([
      count("classroom_enrollments", "student_id"),
      count("classrooms", "tutor_id"),
      count("course_enrollments", "student_id"),
      count("courses", "creator_id"),
      count("quiz_entries", "user_id"),
      count("support_tickets", "user_id"),
      count("referrals", "referrer_id"),
    ]);

    return {
      id: u.id,
      name: u.displayName,
      email: u.email,
      role: u.role,
      accountType: u.accountType,
      avatarUrl: u.avatarUrl,
      joinedAt: u.createdAt ? new Date(u.createdAt).toISOString() : null,
      lastSeenAt: seen?.seen ? new Date(seen.seen).toISOString() : null,
      profile: {
        username: profile?.username ?? null,
        state: profile?.state ?? null,
        location: profile?.location ?? null,
        phone: profile?.phone ?? null,
        occupation: profile?.occupation ?? null,
        bio: profile?.bio ?? null,
      },
      money: {
        balanceKobo: balance,
        withdrawableKobo: w.withdrawableKobo,
        depositedKobo: sums.deposited,
        earnedKobo: stats.totalEarnedKobo,
        withdrawnKobo: Math.abs(sums.withdrawn),
        pendingWithdrawalKobo: pending.n,
      },
      activity: { classesJoined, classesTaught, coursesEnrolled, coursesCreated, certificates: stats.certificates, quizEntries, complaints, referrals },
      flags: { isTutor: tutor?.status === "approved", tutorStatus: tutor?.status ?? null, isAgent: !!agent },
      status: {
        state: accountState(u),
        suspendedUntil: u.suspendedUntil ? new Date(u.suspendedUntil).toISOString() : null,
        suspensionReason: u.suspensionReason,
        removedAt: u.removedAt ? new Date(u.removedAt).toISOString() : null,
        removalReason: u.removalReason,
      },
      recent: recent.map((r) => ({ id: r.id, kind: r.kind, amountKobo: r.amountKobo, note: r.note, createdAt: new Date(r.createdAt).toISOString() })),
    } satisfies OutputType;
  });
}