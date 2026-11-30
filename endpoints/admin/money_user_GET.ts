import { sql } from "kysely";
import { db } from "../../helpers/db";
import { HttpError } from "../../helpers/HttpError";
import { INCOME_KINDS } from "../../helpers/incomeRules";
import { MOVED_KINDS, OFFSET_KINDS, SPEND_KINDS } from "../../helpers/spendRules";
import { runEndpoint } from "../../helpers/runEndpoint";
import { schema, type OutputType } from "./money_user_GET.schema";

// Admin: one member's income and spending by kind, plus their latest 100 money entries with the reason (note) for each.
export async function handle(request: Request) {
  return runEndpoint(request, { rule: "admin", schema }, async (_actor, input) => {
    const user = await db.selectFrom("users").select(["id", "displayName", "email"]).where("id", "=", input.userId).executeTakeFirst();
    if (!user) throw new HttpError(404, "Member not found");
    const kinds = [...INCOME_KINDS, ...SPEND_KINDS, ...MOVED_KINDS, ...OFFSET_KINDS];
    const totals = await db
      .selectFrom("ledgerEntries")
      .select(["kind", sql<number>`sum(amount_kobo)::bigint`.as("total")])
      .where("userId", "=", user.id)
      .where("kind", "in", kinds)
      .groupBy("kind")
      .execute();
    const entries = await db
      .selectFrom("ledgerEntries")
      .select(["id", "kind", "amountKobo", "note", "createdAt"])
      .where("userId", "=", user.id)
      .where("kind", "in", kinds)
      .orderBy("id", "desc")
      .limit(100)
      .execute();
    return {
      user: { id: user.id, name: user.displayName, email: user.email },
      byKind: totals.map((t) => ({ kind: t.kind, totalKobo: Number(t.total) })),
      entries: entries.map((e) => ({ id: e.id, kind: e.kind, amountKobo: e.amountKobo, note: e.note, createdAt: new Date(e.createdAt).toISOString() })),
    } satisfies OutputType;
  });
}
