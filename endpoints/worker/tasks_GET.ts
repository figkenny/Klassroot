import { sql } from "kysely";
import { db } from "../../helpers/db";
import { runEndpoint } from "../../helpers/runEndpoint";
import { splitReward } from "../../helpers/splitReward";
import type { OutputType } from "./tasks_GET.schema";

export async function handle(request: Request) {
  return runEndpoint(request, { rule: "worker" }, async (actor) => {
    const rows = await db
      .selectFrom("tasks")
      .select([
        "id",
        "platform",
        "action",
        "title",
        "instructions",
        "targetUrl",
        "customCommentText",
        "priceKobo",
        "slotsTotal",
        sql<number>`(select count(*)::int from submissions s where s.task_id = tasks.id and s.status <> 'rejected')`.as("used"),
      ])
      .where("status", "=", "open")
      .where(
        sql<boolean>`not exists (select 1 from submissions s where s.task_id = tasks.id and s.worker_id = ${actor.id})`
      )
      .orderBy("createdAt", "desc")
      .limit(100)
      .execute();

    return rows
      .filter((r) => r.used < r.slotsTotal)
      .map((r) => ({
        id: r.id,
        platform: r.platform,
        action: r.action,
        title: r.title,
        instructions: r.instructions,
        targetUrl: r.targetUrl,
        customCommentText: r.customCommentText,
        rewardKobo: splitReward(r.priceKobo).workerKobo,
        slotsLeft: r.slotsTotal - r.used,
      })) satisfies OutputType;
  });
}