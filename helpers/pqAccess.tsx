import { sql, type Kysely } from "kysely";
import type { DB } from "./schema";
import type { Actor } from "./Actor";
import { HttpError } from "./HttpError";
import { getSetting } from "./offerwallSettings";
import { parsePrices } from "./pastQuestions";

// Backend only. Past Questions and Mock Exams need an active subscription (admins can always look inside).
export const SETTING_PQ_PRICES = "pq_prices";

export const getPqPrices = async () => parsePrices(await getSetting(SETTING_PQ_PRICES));

// When the member's subscription ends (the latest end date), or null if they never subscribed
export async function getPqExpiry(conn: Pick<Kysely<DB>, "selectFrom">, userId: number): Promise<Date | null> {
  const row = await conn
    .selectFrom("pqSubscriptions")
    .select(sql<Date | null>`max(expires_at)`.as("expiresAt"))
    .where("userId", "=", userId)
    .executeTakeFirst();
  return row?.expiresAt ? new Date(row.expiresAt) : null;
}

export async function isPqSubscribed(conn: Pick<Kysely<DB>, "selectFrom">, actor: Actor): Promise<boolean> {
  if (actor.role === "admin") return true;
  const end = await getPqExpiry(conn, actor.id);
  return end !== null && end.getTime() > Date.now();
}

export async function requirePqSubscription(conn: Pick<Kysely<DB>, "selectFrom">, actor: Actor): Promise<void> {
  if (!(await isPqSubscribed(conn, actor))) {
    throw new HttpError(402, "Past Questions and Mock Exams need a subscription. Subscribe to unlock them.");
  }
}
