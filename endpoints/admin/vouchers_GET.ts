import { sql } from "kysely";
import { db } from "../../helpers/db";
import { shownStatus } from "../../helpers/giftVouchers";
import { runEndpoint } from "../../helpers/runEndpoint";
import { schema, type OutputType } from "./vouchers_GET.schema";

// Every voucher, newest first (the latest 300), with what is still owed. Admin only.
export async function handle(request: Request) {
  return runEndpoint(request, { rule: "admin", schema }, async (_actor, input) => {
    const like = `%${input.q.replace(/[\\%_]/g, (m) => `\\${m}`)}%`;
    let qb = db
      .selectFrom("giftVouchers as v")
      .leftJoin("users as p", "p.id", "v.purchaserId")
      .leftJoin("users as r", "r.id", "v.redeemedBy")
      .select([
        "v.id",
        "v.code",
        "v.amountKobo",
        "v.status",
        "v.batchLabel",
        "v.issuedByAdmin",
        "v.createdAt",
        "v.expiresAt",
        "v.redeemedAt",
        "p.email as purchaserEmail",
        "r.email as redeemerEmail",
      ]);
    if (input.q) qb = qb.where(sql<boolean>`(v.code ilike ${like} or p.email ilike ${like} or r.email ilike ${like} or v.batch_label ilike ${like})`);
    if (input.filter === "active") qb = qb.where("v.status", "=", "active").where("v.expiresAt", ">", new Date());
    else if (input.filter === "expired") qb = qb.where("v.status", "=", "active").where("v.expiresAt", "<=", new Date());
    else if (input.filter === "redeemed" || input.filter === "cancelled") qb = qb.where("v.status", "=", input.filter);

    const [rows, sums] = await Promise.all([
      qb.orderBy("v.id", "desc").limit(300).execute(),
      db
        .selectFrom("giftVouchers")
        .select([
          sql<number>`coalesce(sum(amount_kobo) filter (where status = 'active' and expires_at > now()), 0)::int`.as("outstandingKobo"),
          sql<number>`count(*) filter (where status = 'active' and expires_at > now())::int`.as("outstandingCount"),
          sql<number>`coalesce(sum(amount_kobo) filter (where status = 'redeemed'), 0)::int`.as("redeemedKobo"),
          sql<number>`count(*) filter (where status = 'redeemed')::int`.as("redeemedCount"),
        ])
        .executeTakeFirstOrThrow(),
    ]);
    return {
      items: rows.map((v) => ({
        id: v.id,
        code: v.code,
        amountKobo: v.amountKobo,
        status: shownStatus(v),
        source: v.issuedByAdmin ? `Batch: ${v.batchLabel || "unnamed"}` : v.purchaserEmail ?? "-",
        issuedByAdmin: v.issuedByAdmin,
        createdAt: new Date(v.createdAt).toISOString(),
        expiresAt: new Date(v.expiresAt).toISOString(),
        redeemedAt: v.redeemedAt ? new Date(v.redeemedAt).toISOString() : null,
        redeemedBy: v.redeemerEmail,
      })),
      summary: sums,
    } satisfies OutputType;
  });
}
