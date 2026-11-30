import { sql } from "kysely";
import { db } from "../../helpers/db";
import { getKpRate, getKpSettings, settleKpDays } from "../../helpers/kpEngine";
import { KP_KOBO_PER_KP, KP_SUPPLY_CAP, dailyPool, lagosDay, seasonOf } from "../../helpers/kpRules";
import { runEndpoint } from "../../helpers/runEndpoint";
import type { OutputType } from "./kp_GET.schema";

// Admin: how Klassroot Points are doing: pool, supply, holders and the last settled days.
export async function handle(request: Request) {
  return runEndpoint(request, { rule: "admin" }, async () => {
    await settleKpDays();
    const { launchDay, basePool } = await getKpSettings();
    const s = seasonOf(lagosDay(), launchDay);
    const totals = await sql<{ issued: string; holders: string; circ: string }>`
      select (select coalesce(sum(pool - expired),0) from kp_days)::text as issued,
             (select count(*) from (select user_id from kp_ledger group by user_id having sum(amount) > 0) h)::text as holders,
             (select coalesce(sum(amount),0) from kp_ledger)::text as circ`.execute(db);
    const days = await sql<{ day: string; season: number; pool: string; issued: string; expired: string; participants: number; noSale: boolean }>`
      select to_char(day,'YYYY-MM-DD') as day, season, pool::text, issued::text, expired::text, participants, no_sale as "noSale"
      from kp_days order by day desc limit 14`.execute(db);
    const disc = await sql<{ today: string; month: string; all: string; used: number; paid: number }>`
      select coalesce(sum(kp_used) filter (where (created_at at time zone 'Africa/Lagos')::date = (now() at time zone 'Africa/Lagos')::date),0)::text as today,
             coalesce(sum(kp_used) filter (where (created_at at time zone 'Africa/Lagos') >= date_trunc('month', now() at time zone 'Africa/Lagos')),0)::text as month,
             coalesce(sum(kp_used),0)::text as "all",
             (count(*) filter (where kp_used > 0))::int as used,
             (count(*) filter (where price_kobo > 0))::int as paid
      from classroom_enrollments`.execute(db);
    const dr = disc.rows[0];
    const t = totals.rows[0];
    return {
      launchDay,
      basePool,
      ngnPerUsd: await getKpRate(),
      season: s.season + 1,
      dayOfSeason: s.dayOfSeason,
      todayPool: dailyPool(s.season, basePool),
      issued: Number(t?.issued ?? 0),
      cap: KP_SUPPLY_CAP,
      holders: Number(t?.holders ?? 0),
      inCirculation: Number(t?.circ ?? 0),
      discounts: {
        todayKobo: Number(dr?.today ?? 0) * KP_KOBO_PER_KP,
        monthKobo: Number(dr?.month ?? 0) * KP_KOBO_PER_KP,
        allKobo: Number(dr?.all ?? 0) * KP_KOBO_PER_KP,
        classesAll: dr?.used ?? 0,
        classesAllPaid: dr?.paid ?? 0,
      },
      days: days.rows.map((d) => ({ day: d.day, season: d.season, pool: Number(d.pool), issued: Number(d.issued), expired: Number(d.expired), participants: d.participants, noSale: d.noSale === true })),
    } satisfies OutputType;
  });
}
