import { sql } from "kysely";
import { db } from "../../helpers/db";
import { PQ_BODY_KEYS, PQ_PLAN_MONTHS, type PqBody, type PqMode } from "../../helpers/pastQuestions";
import { getPqExpiry, getPqPrices } from "../../helpers/pqAccess";
import type { PqAttemptSummary, PqCatalogBody } from "../../helpers/pqTypes";
import { runEndpoint } from "../../helpers/runEndpoint";
import type { OutputType } from "./overview_GET.schema";

// What is inside Past Questions (open to everyone, so people can see what they would unlock), the member's
// subscription, and their recent attempts.
export async function handle(request: Request) {
  return runEndpoint(request, { rule: "any" }, async (actor) => {
    const [expiry, prices, rows, attempts] = await Promise.all([
      getPqExpiry(db, actor.id),
      getPqPrices(),
      db
        .selectFrom("pqQuestions")
        .select(["body", "subject", sql<number>`count(*)::int`.as("n"), sql<(number | null)[]>`array_agg(distinct year order by year desc)`.as("years")])
        .where("status", "=", "published")
        .groupBy(["body", "subject"])
        .orderBy("subject")
        .execute(),
      db
        .selectFrom("pqAttempts")
        .select(["id", "body", "mode", "subjects", "total", "correct", "startedAt", "submittedAt"])
        .where("userId", "=", actor.id)
        .orderBy("id", "desc")
        .limit(15)
        .execute(),
    ]);
    const catalog: PqCatalogBody[] = PQ_BODY_KEYS.map((body) => ({
      body,
      subjects: rows
        .filter((r) => r.body === body)
        .map((r) => ({ subject: r.subject, count: r.n, years: (r.years ?? []).filter((y): y is number => typeof y === "number") })),
    }));
    const subscribed = actor.role === "admin" || (expiry !== null && expiry.getTime() > Date.now());
    return {
      subscribed,
      isAdmin: actor.role === "admin",
      expiresAt: expiry ? expiry.toISOString() : null,
      prices: PQ_PLAN_MONTHS.map((m) => ({ months: m, priceKobo: prices[m] })),
      catalog,
      attempts: attempts.map(
        (a): PqAttemptSummary => ({
          id: a.id,
          body: a.body as PqBody,
          mode: a.mode as PqMode,
          subjects: Array.isArray(a.subjects) ? (a.subjects as unknown[]).filter((s): s is string => typeof s === "string") : [],
          total: a.total,
          correct: a.correct,
          startedAt: new Date(a.startedAt).toISOString(),
          submittedAt: a.submittedAt ? new Date(a.submittedAt).toISOString() : null,
        })
      ),
    } satisfies OutputType;
  });
}
