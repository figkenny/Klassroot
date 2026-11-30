import { sql } from "kysely";
import { db } from "../../helpers/db";
import { runEndpoint } from "../../helpers/runEndpoint";
import { schema, type OutputType } from "./jobs_GET.schema";

// Admin view of the Jobs marketplace: money held in escrow, disputes waiting for a decision, and every job.
export async function handle(request: Request) {
  return runEndpoint(request, { rule: "admin", schema }, async (_actor, input) => {
    const filter = input.filter ?? "disputed";
    let q = db
      .selectFrom("jobs")
      .innerJoin("users as p", "p.id", "jobs.posterId")
      .leftJoin("users as w", "w.id", "jobs.workerId")
      .leftJoin("users as d", "d.id", "jobs.disputeBy")
      .select([
        "jobs.id", "jobs.title", "jobs.status", "jobs.priceKobo", "jobs.feeKobo", "jobs.disputeReason", "jobs.submitNote", "jobs.fileKey", "jobs.createdAt",
        "p.displayName as posterName", "p.email as posterEmail", "w.displayName as workerName", "w.email as workerEmail", "d.displayName as disputedBy",
      ]);
    if (filter === "disputed") q = q.where("jobs.status", "=", "disputed");
    if (filter === "active") q = q.where("jobs.status", "in", ["assigned", "submitted", "disputed"]);
    const rows = await q.orderBy("jobs.id", "desc").limit(200).execute();
    const stats = await db
      .selectFrom("jobs")
      .select([
        sql<number>`coalesce(sum(price_kobo) filter (where status in ('assigned','submitted','disputed')), 0)::int`.as("held"),
        sql<number>`count(*) filter (where status = 'disputed')::int`.as("disputed"),
        sql<number>`coalesce(sum(fee_kobo) filter (where status = 'paid'), 0)::int`.as("fees"),
      ])
      .executeTakeFirstOrThrow();
    return {
      jobs: rows.map((r) => ({
        id: r.id, title: r.title, status: r.status, priceKobo: r.priceKobo, feeKobo: r.feeKobo,
        posterName: r.posterName, posterEmail: r.posterEmail, workerName: r.workerName, workerEmail: r.workerEmail,
        disputeReason: r.disputeReason, disputedBy: r.disputedBy, submitNote: r.submitNote, hasFile: !!r.fileKey,
        createdAt: new Date(r.createdAt).toISOString(),
      })),
      heldKobo: stats.held,
      disputedCount: stats.disputed,
      paidFeeKobo: stats.fees,
    } satisfies OutputType;
  });
}
