import { sql, type Kysely } from "kysely";
import type { DB } from "./schema";

export async function getBalanceKobo(
  conn: Pick<Kysely<DB>, "selectFrom">,
  userId: number
): Promise<number> {
  const row = await conn
    .selectFrom("ledgerEntries")
    .select(sql<number>`coalesce(sum(amount_kobo), 0)::int`.as("balance"))
    .where("userId", "=", userId)
    .executeTakeFirstOrThrow();
  return row.balance;
}