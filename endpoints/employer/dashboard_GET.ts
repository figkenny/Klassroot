import { sql } from "kysely";
import { db } from "../../helpers/db";
import { getBalanceKobo } from "../../helpers/getBalanceKobo";
import { runEndpoint } from "../../helpers/runEndpoint";
import type { OutputType } from "./dashboard_GET.schema";

export async function handle(request: Request) {
  return runEndpoint(request, { rule: "employer" }, async (actor) => {
    const [balanceKobo, setting, tasks, deposits] = await Promise.all([
      getBalanceKobo(db, actor.id),
      db.selectFrom("appSettings").select("value").where("key", "=", "payment_instructions").executeTakeFirst(),
      db
        .selectFrom("tasks")
        .select([
          "id",
          "title",
          "platform",
          "action",
          "priceKobo",
          "slotsTotal",
          "status",
          sql<number>`(select count(*)::int from submissions s where s.task_id = tasks.id and s.status <> 'rejected')`.as("used"),
          sql<number>`(select count(*)::int from submissions s where s.task_id = tasks.id and s.status = 'pending')`.as("pending"),
        ])
        .where("employerId", "=", actor.id)
        .orderBy("createdAt", "desc")
        .limit(100)
        .execute(),
      db
        .selectFrom("deposits")
        .select(["id", "amountKobo", "reference", "status", "createdAt"])
        .where("userId", "=", actor.id)
        .orderBy("createdAt", "desc")
        .limit(20)
        .execute(),
    ]);
    return {
      balanceKobo,
      paymentInstructions: setting?.value ?? "",
      tasks,
      deposits: deposits.map((d) => ({ ...d, createdAt: new Date(d.createdAt) })),
    } satisfies OutputType;
  });
}