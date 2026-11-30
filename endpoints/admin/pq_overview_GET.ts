import { sql } from "kysely";
import { db } from "../../helpers/db";
import { PQ_BODY_KEYS, PQ_PLAN_MONTHS } from "../../helpers/pastQuestions";
import { getPqPrices } from "../../helpers/pqAccess";
import { runEndpoint } from "../../helpers/runEndpoint";
import type { OutputType } from "./pq_overview_GET.schema";

export async function handle(request: Request) {
  return runEndpoint(request, { rule: "admin" }, async () => {
    const [prices, subs, counts] = await Promise.all([
      getPqPrices(),
      db
        .selectFrom("pqSubscriptions")
        .select([
          sql<number>`count(distinct user_id) filter (where expires_at > now())::int`.as("active"),
          sql<number>`coalesce(sum(price_kobo), 0)::int`.as("revenue"),
        ])
        .executeTakeFirstOrThrow(),
      db
        .selectFrom("pqQuestions")
        .select(["body", sql<number>`count(*) filter (where status = 'published')::int`.as("published"), sql<number>`count(*) filter (where status = 'draft')::int`.as("draft")])
        .groupBy("body")
        .execute(),
    ]);
    return {
      prices: PQ_PLAN_MONTHS.map((m) => ({ months: m, priceKobo: prices[m] })),
      activeSubscribers: subs.active,
      revenueKobo: subs.revenue,
      questionsByBody: PQ_BODY_KEYS.map((body) => {
        const c = counts.find((x) => x.body === body);
        return { body, published: c?.published ?? 0, draft: c?.draft ?? 0 };
      }),
    } satisfies OutputType;
  });
}
