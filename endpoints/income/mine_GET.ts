import { sql } from "kysely";
import { db } from "../../helpers/db";
import { INCOME_KINDS, type IncomeKind } from "../../helpers/incomeRules";
import { runEndpoint } from "../../helpers/runEndpoint";
import { type OutputType } from "./mine_GET.schema";

// What the caller has earned, by source, with today and this month counted on the Lagos calendar.
export async function handle(request: Request) {
  return runEndpoint(request, { rule: "member" }, async (actor) => {
    const kinds = [...INCOME_KINDS];
    const rows = await db
      .selectFrom("ledgerEntries")
      .select([
        "kind",
        sql<number>`coalesce(sum(amount_kobo),0)::bigint`.as("total"),
        sql<number>`coalesce(sum(amount_kobo) filter (where (created_at at time zone 'Africa/Lagos') >= date_trunc('month', now() at time zone 'Africa/Lagos')),0)::bigint`.as("month"),
        sql<number>`coalesce(sum(amount_kobo) filter (where (created_at at time zone 'Africa/Lagos')::date = (now() at time zone 'Africa/Lagos')::date),0)::bigint`.as("today"),
      ])
      .where("userId", "=", actor.id)
      .where("kind", "in", kinds)
      .groupBy("kind")
      .execute();
    const sources = rows.map((r) => ({ kind: r.kind as IncomeKind, totalKobo: Number(r.total), monthKobo: Number(r.month), todayKobo: Number(r.today) }));
    const recent = await db
      .selectFrom("ledgerEntries")
      .select(["id", "kind", "amountKobo", "note", "createdAt"])
      .where("userId", "=", actor.id)
      .where("kind", "in", kinds)
      .orderBy("id", "desc")
      .limit(30)
      .execute();
    return {
      todayKobo: sources.reduce((a, s) => a + s.todayKobo, 0),
      monthKobo: sources.reduce((a, s) => a + s.monthKobo, 0),
      allKobo: sources.reduce((a, s) => a + s.totalKobo, 0),
      sources: sources.sort((a, b) => b.totalKobo - a.totalKobo),
      recent: recent.map((e) => ({ id: e.id, kind: e.kind as IncomeKind, amountKobo: e.amountKobo, note: e.note, createdAt: new Date(e.createdAt).toISOString() })),
    } satisfies OutputType;
  });
}
