import { sql } from "kysely";
import { db } from "../../helpers/db";
import { MOVED_KEYS, MOVED_KINDS, OFFSET_KINDS, SPEND_KEY_OF, SPEND_KINDS, type SpendKey } from "../../helpers/spendRules";
import { runEndpoint } from "../../helpers/runEndpoint";
import type { OutputType } from "./spending_GET.schema";

// What the caller spent (and moved out), by category. Refunds are netted off. Today / this month use the Lagos calendar.
export async function handle(request: Request) {
  return runEndpoint(request, { rule: "member" }, async (actor) => {
    const kinds = [...SPEND_KINDS, ...MOVED_KINDS, ...OFFSET_KINDS];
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
    // spending is stored as negative amounts; refunds are positive and cancel part of it
    const byKey = new Map<SpendKey, { totalKobo: number; monthKobo: number; todayKobo: number }>();
    for (const r of rows) {
      const key = SPEND_KEY_OF[r.kind];
      if (!key) continue;
      const cur = byKey.get(key) ?? { totalKobo: 0, monthKobo: 0, todayKobo: 0 };
      cur.totalKobo -= Number(r.total);
      cur.monthKobo -= Number(r.month);
      cur.todayKobo -= Number(r.today);
      byKey.set(key, cur);
    }
    const sources = [...byKey.entries()].map(([key, v]) => ({ key, ...v })).filter((s) => s.totalKobo > 0).sort((a, b) => b.totalKobo - a.totalKobo);
    const spent = sources.filter((s) => !MOVED_KEYS.includes(s.key));
    const recent = await db
      .selectFrom("ledgerEntries")
      .select(["id", "kind", "amountKobo", "note", "createdAt"])
      .where("userId", "=", actor.id)
      .where("kind", "in", [...SPEND_KINDS, ...MOVED_KINDS])
      .orderBy("id", "desc")
      .limit(30)
      .execute();
    return {
      todayKobo: spent.reduce((a, s) => a + s.todayKobo, 0),
      monthKobo: spent.reduce((a, s) => a + s.monthKobo, 0),
      allKobo: spent.reduce((a, s) => a + s.totalKobo, 0),
      sources,
      recent: recent.map((e) => ({ id: e.id, key: SPEND_KEY_OF[e.kind], amountKobo: Math.abs(e.amountKobo), note: e.note, createdAt: new Date(e.createdAt).toISOString() })),
    } satisfies OutputType;
  });
}
