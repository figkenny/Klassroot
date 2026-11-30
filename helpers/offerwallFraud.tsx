import { sql } from "kysely";
import { db } from "./db";

export type RiskLevel = "LOW" | "MEDIUM" | "HIGH" | "BLOCKED";

export const riskFromScore = (score: number): RiskLevel =>
  score >= 9 ? "BLOCKED" : score >= 6 ? "HIGH" : score >= 3 ? "MEDIUM" : "LOW";

// Backend only. Combines several weak signals into a risk level; one signal alone never blocks anyone.
export async function getRiskLevel(userId: number): Promise<{ level: RiskLevel; score: number }> {
  const row = await db
    .selectFrom("fraudFlags")
    .select(sql<number>`coalesce(sum(severity), 0)::int`.as("score"))
    .where("userId", "=", userId)
    .where("resolved", "=", false)
    .where("createdAt", ">", new Date(Date.now() - 30 * 24 * 3600 * 1000))
    .executeTakeFirstOrThrow();
  return { level: riskFromScore(row.score), score: row.score };
}

async function flag(userId: number, signal: string, severity: number, detail: string) {
  // one flag per signal per day, so a burst can't inflate the score
  const dup = await db
    .selectFrom("fraudFlags")
    .select("id")
    .where("userId", "=", userId)
    .where("signal", "=", signal)
    .where("createdAt", ">", new Date(Date.now() - 24 * 3600 * 1000))
    .executeTakeFirst();
  if (dup) return;
  await db.insertInto("fraudFlags").values({ userId, signal, severity, detail }).execute();
}

// Called after a conversion is recorded. Never throws.
export async function assessConversion(userId: number, hint?: { providerFraudScore?: string | null }): Promise<void> {
  try {
    const recent = await db
      .selectFrom("conversions")
      .select(sql<number>`count(*)::int`.as("n"))
      .where("userId", "=", userId)
      .where("kind", "=", "complete")
      .where("createdAt", ">", new Date(Date.now() - 10 * 60 * 1000))
      .executeTakeFirstOrThrow();
    if (recent.n >= 10) await flag(userId, "rapid_conversions", 2, `${recent.n} conversions in 10 minutes`);

    const reversals = await db
      .selectFrom("conversions")
      .select(sql<number>`count(*)::int`.as("n"))
      .where("userId", "=", userId)
      .where("kind", "=", "reversal")
      .where("usdMicro", "<", "0")
      .where("createdAt", ">", new Date(Date.now() - 30 * 24 * 3600 * 1000))
      .executeTakeFirstOrThrow();
    if (reversals.n >= 3) await flag(userId, "repeated_reversals", 3, `${reversals.n} reversals in 30 days`);

    const fs = hint?.providerFraudScore?.toUpperCase();
    if (fs === "BAD") await flag(userId, "provider_fraud_score_bad", 3, "Provider rated this conversion's user as BAD");
    else if (fs === "MEDIUM") await flag(userId, "provider_fraud_score_medium", 1, "Provider rated this user as MEDIUM");
  } catch (e) {
    console.error("fraud assessment failed", e);
  }
}