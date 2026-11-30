import { sql } from "kysely";
import { db } from "../../helpers/db";
import { runEndpoint } from "../../helpers/runEndpoint";
import type { OutputType } from "./history_GET.schema";

export async function handle(request: Request) {
  return runEndpoint(request, { rule: "member" }, async (actor) => {
    const [subs, wds] = await Promise.all([
      db
        .selectFrom("submissions")
        .innerJoin("tasks", "tasks.id", "submissions.taskId")
        .select([
          "submissions.id",
          "tasks.title as taskTitle",
          "tasks.platform",
          "tasks.action",
          "submissions.status",
          "submissions.workerKobo",
          sql<boolean>`exists (select 1 from reviews r where r.submission_id = submissions.id and r.reviewer_id = ${actor.id})`.as("rated"),
          "submissions.createdAt",
        ])
        .where("submissions.workerId", "=", actor.id)
        .orderBy("submissions.createdAt", "desc")
        .limit(50)
        .execute(),
      db
        .selectFrom("withdrawals")
        .select(["id", "amountKobo", "feeKobo", "bankName", "accountNumber", "status", "createdAt"])
        .where("userId", "=", actor.id)
        .orderBy("createdAt", "desc")
        .limit(50)
        .execute(),
    ]);
    return {
      submissions: subs.map((s) => ({ ...s, createdAt: new Date(s.createdAt) })),
      withdrawals: wds.map((w) => ({ ...w, createdAt: new Date(w.createdAt) })),
    } satisfies OutputType;
  });
}