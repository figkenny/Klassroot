import { sql } from "kysely";
import { db } from "../../helpers/db";
import { runEndpoint } from "../../helpers/runEndpoint";
import { schema, type OutputType } from "./deposits_GET.schema";

const PAGE_SIZE = 25;

// Admin: every deposit record — who paid, how much, how, and when. Confirmed deposits by default.
export async function handle(request: Request) {
  return runEndpoint(request, { rule: "admin", schema }, async (_actor, input) => {
    const like = `%${input.q.replace(/[%_\\]/g, "\\$&")}%`;
    const filtered = () => {
      let qb = db.selectFrom("deposits").innerJoin("users", "users.id", "deposits.userId");
      if (input.status !== "all") qb = qb.where("deposits.status", "=", input.status);
      if (input.q) {
        qb = qb.where((eb) =>
          eb.or([
            eb("users.displayName", "ilike", like),
            eb("users.email", "ilike", like),
            eb("deposits.reference", "ilike", like),
          ])
        );
      }
      return qb;
    };

    const [agg, rows] = await Promise.all([
      filtered()
        .select([sql<number>`count(*)::int`.as("n"), sql<number>`coalesce(sum(deposits.amount_kobo), 0)::int`.as("sum")])
        .executeTakeFirstOrThrow(),
      filtered()
        .select([
          "deposits.id",
          "deposits.userId",
          "users.displayName as userName",
          "users.email as userEmail",
          "deposits.amountKobo",
          "deposits.status",
          "deposits.provider",
          "deposits.reference",
          "deposits.createdAt",
          "deposits.processedAt",
        ])
        .orderBy(sql`coalesce(deposits.processed_at, deposits.created_at)`, "desc")
        .orderBy("deposits.id", "desc")
        .limit(PAGE_SIZE)
        .offset((input.page - 1) * PAGE_SIZE)
        .execute(),
    ]);

    return {
      items: rows.map((r) => ({
        id: r.id,
        userId: r.userId,
        userName: r.userName,
        userEmail: r.userEmail,
        amountKobo: r.amountKobo,
        status: r.status,
        method: r.provider ?? "manual",
        reference: r.reference,
        createdAt: new Date(r.createdAt),
        processedAt: r.processedAt ? new Date(r.processedAt) : null,
      })),
      total: agg.n,
      page: input.page,
      pageSize: PAGE_SIZE,
      sumKobo: agg.sum,
    } satisfies OutputType;
  });
}
