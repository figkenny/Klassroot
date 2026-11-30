import { db } from "../../helpers/db";
import { getChatPhotoUrl } from "../../helpers/getChatPhotoUrl";
import { runEndpoint } from "../../helpers/runEndpoint";
import type { OutputType } from "./pending_GET.schema";

export async function handle(request: Request) {
  return runEndpoint(request, { rule: "staff" }, async (actor) => {
    const rows = await db
      .selectFrom("submissions")
      .innerJoin("tasks", "tasks.id", "submissions.taskId")
      .innerJoin("users", "users.id", "submissions.workerId")
      .select([
        "submissions.id",
        "tasks.title as taskTitle",
        "tasks.platform",
        "tasks.action",
        "tasks.targetUrl",
        "users.displayName as workerName",
        "users.email as workerEmail",
        "submissions.proofText",
        "submissions.proofUrl",
        "submissions.proofImageKey",
        "submissions.workerKobo",
        "submissions.createdAt",
      ])
      .where("submissions.status", "=", "pending")
      .$if(actor.role !== "admin", (qb) => qb.where("tasks.employerId", "=", actor.id))
      .orderBy("submissions.createdAt", "asc")
      .limit(100)
      .execute();
    const urls = await Promise.all(rows.map((r) => getChatPhotoUrl(r.proofImageKey)));
    return rows.map(({ proofImageKey: _k, ...r }, i) => ({
      ...r,
      proofImageUrl: urls[i],
      createdAt: new Date(r.createdAt),
    })) satisfies OutputType;
  });
}