import { sql, type RawBuilder } from "kysely";
import { db } from "../../helpers/db";
import { cachedStat } from "../../helpers/cachedStat";
import { getKoboPerUsd } from "../../helpers/offerwallSettings";
import { incomeRowsSql, type IncomeRow } from "../../helpers/ownerIncome";
import { runEndpoint } from "../../helpers/runEndpoint";
import { schema, type OutputType } from "./earnings_GET.schema";

const PAGE = 50;

// Everything the owner earns, line by line: what it was for, who paid, how much they paid, the percentage kept, and the date.
export async function handle(request: Request) {
  return runEndpoint(request, { rule: "admin", schema }, async (_actor, input) => {
    const rate = await getKoboPerUsd();
    const like = `%${input.q.replace(/[\\%_]/g, (m) => `\\${m}`)}%`;
    const tz = sql`'Africa/Lagos'`;
    const filters: RawBuilder<unknown>[] = [];
    if (input.from) filters.push(sql`at >= (${input.from}::date)::timestamp AT TIME ZONE ${tz}`);
    if (input.to) filters.push(sql`at < ((${input.to}::date + 1))::timestamp AT TIME ZONE ${tz}`);
    if (input.q) filters.push(sql`(label ILIKE ${like} OR from_name ILIKE ${like} OR coalesce(to_name, '') ILIKE ${like})`);
    const where = filters.length ? sql`WHERE ${sql.join(filters, sql` AND `)}` : sql``;
    const sourceWhere = input.source === "all" ? sql`` : sql`${filters.length ? sql`AND` : sql`WHERE`} source = ${input.source}`;
    const cte = sql`WITH rows AS (${incomeRowsSql(rate)})`;

    const [list, count, by, sums, notCounted] = await Promise.all([
      sql<IncomeRow>`${cte} SELECT * FROM rows ${where} ${sourceWhere} ORDER BY at DESC NULLS LAST, label LIMIT ${PAGE} OFFSET ${(input.page - 1) * PAGE}`.execute(db),
      sql<{ n: number }>`${cte} SELECT count(*)::int AS n FROM rows ${where} ${sourceWhere}`.execute(db),
      sql<{ source: string; n: number; gross: number; share: number }>`${cte}
        SELECT source, count(*)::int AS n, coalesce(sum(gross), 0)::int AS gross, coalesce(sum(share), 0)::int AS share
        FROM rows ${where} ${filters.length ? sql`AND` : sql`WHERE`} counted GROUP BY source`.execute(db),
      // today / this month / all time cover every payment ever made and do not depend on the filters: shared for 60 seconds
      cachedStat("admin_earnings_summary", 60_000, async () => {
        const r = await sql<{ today: number; month: number; all: number }>`${cte}
        SELECT
          coalesce(sum(share) FILTER (WHERE counted AND at >= date_trunc('day', now() AT TIME ZONE ${tz}) AT TIME ZONE ${tz}), 0)::int AS today,
          coalesce(sum(share) FILTER (WHERE counted AND at >= date_trunc('month', now() AT TIME ZONE ${tz}) AT TIME ZONE ${tz}), 0)::int AS month,
          coalesce(sum(share) FILTER (WHERE counted), 0)::int AS "all"
        FROM rows`.execute(db);
        return r;
      }),
      sql<{ n: number; share: number }>`${cte} SELECT count(*)::int AS n, coalesce(sum(share), 0)::int AS share FROM rows ${where} ${filters.length ? sql`AND` : sql`WHERE`} NOT counted`.execute(db),
    ]);

    const pct = (share: number, gross: number) => (gross > 0 ? Math.round((share * 1000) / gross) / 10 : 0);
    return {
      items: list.rows.map((r) => ({
        source: r.source,
        label: r.label,
        fromName: r.from_name,
        fromId: r.from_id,
        toName: r.to_name,
        grossKobo: r.gross,
        shareKobo: r.share,
        percent: pct(r.share, r.gross),
        at: r.at ? new Date(r.at).toISOString() : null,
        counted: r.counted,
        note: r.note,
      })),
      total: count.rows[0]?.n ?? 0,
      page: input.page,
      pageSize: PAGE,
      summary: { todayKobo: sums.rows[0]?.today ?? 0, monthKobo: sums.rows[0]?.month ?? 0, allKobo: sums.rows[0]?.all ?? 0 },
      bySource: by.rows.map((b) => ({ source: b.source, count: b.n, grossKobo: b.gross, shareKobo: b.share, percent: pct(b.share, b.gross) })),
      notCounted: { count: notCounted.rows[0]?.n ?? 0, shareKobo: notCounted.rows[0]?.share ?? 0 },
    } satisfies OutputType;
  });
}