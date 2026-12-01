import { sql } from "kysely";
import { db } from "../../helpers/db";
import { credibilityOf, getKpRate, getKpSettings, hadPaidSale, kpBalances, scoresForDay, settleKpDays } from "../../helpers/kpEngine";
import { KP_SEASON_DAYS, KP_SUPPLY_CAP, credibilityLevel, dailyPool, lagosDay, seasonOf, splitPool } from "../../helpers/kpRules";
import { runEndpoint } from "../../helpers/runEndpoint";
import type { OutputType } from "./summary_GET.schema";

// A member's Klassroot Points: balance, season, today's progress, locks and history. Finished days are settled first.
export async function handle(request: Request) {
  return runEndpoint(request, { rule: "member" }, async (actor) => {
    await settleKpDays();
    const { launchDay, basePool } = await getKpSettings();
    const today = lagosDay();
    const s = seasonOf(today, launchDay);
    const pool = dailyPool(s.season, basePool);

    const bal = await kpBalances(db, actor.id);
    const scores = await scoresForDay(today);
    const my = scores.get(actor.id) ?? 0;
    const total = [...scores.values()].reduce((a, b) => a + b, 0);
    const estimated = total > 0 ? Math.floor((splitPool(pool).activity * my) / total) : 0;

    const hasSale = await hadPaidSale(db, today);
    const cred = await credibilityOf(db, actor.id);
    const lvl = credibilityLevel(cred);

    const issued = await sql<{ v: string }>`select coalesce(sum(pool - expired),0)::text as v from kp_days`.execute(db);
    const locks = await db
      .selectFrom("kpLocks")
      .select(["id", "amount", "periodDays", "unlockAt"])
      .where("userId", "=", actor.id)
      .where("unlockAt", ">", new Date())
      .orderBy("unlockAt", "asc")
      .execute();
    const recent = await db
      .selectFrom("kpLedger")
      .select(["id", "kind", "amount", "note", "createdAt", sql<string | null>`to_char(day, 'YYYY-MM-DD')`.as("day")])
      .where("userId", "=", actor.id)
      .orderBy("id", "desc")
      .limit(40)
      .execute();

    return {
      ...bal,
      ngnPerUsd: await getKpRate(),
      season: { number: s.season + 1, dayOfSeason: s.dayOfSeason, daysLeft: s.daysLeft, length: KP_SEASON_DAYS, dailyPool: pool, nextDailyPool: dailyPool(s.season + 1, basePool) },
      today: { myScore: my, totalScore: total, estimatedKp: estimated, hasSale },
      credibility: { score: cred, level: lvl.name, next: lvl.next },
      supply: { issued: Number(issued.rows[0]?.v ?? 0), cap: KP_SUPPLY_CAP },
      locks: locks.map((l) => ({ id: l.id, amount: Number(l.amount), periodDays: l.periodDays, unlockAt: new Date(l.unlockAt).toISOString() })),
      recent: recent.map((r) => ({ id: r.id, kind: r.kind, amount: Number(r.amount), note: r.note, day: r.day, createdAt: new Date(r.createdAt).toISOString() })),
    } satisfies OutputType;
  });
}
