import { db } from "../../helpers/db";
import { refundJob, releaseJob } from "../../helpers/jobsEngine";
import { notify } from "../../helpers/notify";
import { runEndpoint } from "../../helpers/runEndpoint";
import { schema, type OutputType } from "./job_resolve_POST.schema";

// Admin settles a dispute: pay the worker, or give the poster the money back. Either way it can only happen once.
export async function handle(request: Request) {
  return runEndpoint(request, { rule: "admin", schema }, async (actor, input) => {
    const j = await db.transaction().execute(async (trx) => {
      const row = input.decision === "release" ? await releaseJob(trx, input.jobId, ["disputed"]) : await refundJob(trx, input.jobId, ["disputed"]);
      await trx.updateTable("jobs").set({ resolution: input.note }).where("id", "=", input.jobId).execute();
      await trx
        .insertInto("auditLogs")
        .values({ actorId: actor.id, action: `job_dispute_${input.decision}`, targetType: "job", targetId: String(input.jobId), detail: input.note })
        .execute();
      return row;
    });
    const word = input.decision === "release" ? "was paid to the worker" : "was returned to the poster";
    const body = `Klassroot decided on "${j.title}": the money ${word}. ${input.note}`.slice(0, 250);
    await notify(j.posterId, { type: "job", title: "Dispute decided", body, link: "/dashboard?tab=jobs" });
    if (j.workerId) await notify(j.workerId, { type: "job", title: "Dispute decided", body, link: "/dashboard?tab=jobs" });
    return { ok: true } satisfies OutputType;
  });
}
