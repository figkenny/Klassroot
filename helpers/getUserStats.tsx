import { sql } from "kysely";
import { db } from "./db";

export type UserStats = {
  certificates: number;
  coursesEnrolled: number;
  classesJoined: number;
  rating: number | null;
  reviewCount: number;
  totalEarnedKobo: number;
};

// Backend only. Public-safe numbers shown on profiles.
export async function getUserStats(userId: number): Promise<UserStats> {
  const [certs, courses, classes, rev, earned] = await Promise.all([
    db.selectFrom("certificates").select(sql<number>`count(*)::int`.as("n")).where("studentId", "=", userId).executeTakeFirstOrThrow(),
    db.selectFrom("courseEnrollments").select(sql<number>`count(*)::int`.as("n")).where("studentId", "=", userId).executeTakeFirstOrThrow(),
    db.selectFrom("classroomEnrollments").select(sql<number>`count(*)::int`.as("n")).where("studentId", "=", userId).executeTakeFirstOrThrow(),
    db
      .selectFrom("reviews")
      .select([sql<number>`coalesce(avg(rating), 0)::float`.as("avg"), sql<number>`count(*)::int`.as("n")])
      .where("revieweeId", "=", userId)
      .executeTakeFirstOrThrow(),
    db
      .selectFrom("ledgerEntries")
      .select(sql<number>`coalesce(sum(amount_kobo), 0)::int`.as("total"))
      .where("userId", "=", userId)
      .where("kind", "in", ["task_earning", "classroom_earning", "course_earning", "offer_reward", "referral_reward", "quiz_prize", "job_earning"])
      .executeTakeFirstOrThrow(),
  ]);
  return {
    certificates: certs.n,
    coursesEnrolled: courses.n,
    classesJoined: classes.n,
    rating: rev.n === 0 ? null : Math.round(rev.avg * 10) / 10,
    reviewCount: rev.n,
    totalEarnedKobo: earned.total,
  };
}
