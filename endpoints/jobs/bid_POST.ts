import { db } from "../../helpers/db";
import { HttpError } from "../../helpers/HttpError";
import { notify } from "../../helpers/notify";
import { runEndpoint } from "../../helpers/runEndpoint";
import { formatHours } from "../../helpers/jobRules";
import { schema, type OutputType } from "./bid_POST.schema";

// "I can do it": a worker shows interest with the time they need. Sending again updates the same bid.
export async function handle(request: Request) {
  return runEndpoint(request, { rule: "member", schema }, async (actor, input) => {
    const j = await db.selectFrom("jobs").select(["id", "posterId", "status", "title"]).where("id", "=", input.jobId).executeTakeFirst();
    if (!j || j.status !== "open") throw new HttpError(404, "This job is no longer open.");
    if (j.posterId === actor.id) throw new HttpError(400, "You can't bid on your own job.");
    const existing = await db.selectFrom("jobBids").select("id").where("jobId", "=", j.id).where("workerId", "=", actor.id).executeTakeFirst();
    if (existing) {
      await db.updateTable("jobBids").set({ hours: input.hours, message: input.message ?? "" }).where("id", "=", existing.id).execute();
    } else {
      await db.insertInto("jobBids").values({ jobId: j.id, workerId: actor.id, hours: input.hours, message: input.message ?? "" }).execute();
      await notify(j.posterId, {
        type: "job",
        title: "Someone can do your job",
        body: `${actor.displayName} can finish "${j.title}" in ${formatHours(input.hours)}.`,
        link: "/dashboard?tab=jobs",
      });
    }
    return { ok: true } satisfies OutputType;
  });
}
