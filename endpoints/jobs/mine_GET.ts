import { sql } from "kysely";
import { db } from "../../helpers/db";
import { buildCards } from "../../helpers/jobCards";
import { settleDueJobs } from "../../helpers/jobsEngine";
import { runEndpoint } from "../../helpers/runEndpoint";
import type { OutputType } from "./mine_GET.schema";

// Jobs I posted, and jobs I am doing or have bid on.
export async function handle(request: Request) {
  return runEndpoint(request, { rule: "any" }, async (actor) => {
    await settleDueJobs();
    const posted = await db.selectFrom("jobs").select("id").where("posterId", "=", actor.id).orderBy("id", "desc").limit(100).execute();
    const working = await db
      .selectFrom("jobs")
      .select("id")
      .where((eb) =>
        eb.or([
          eb("workerId", "=", actor.id),
          eb("id", "in", eb.selectFrom("jobBids").select("jobId").where("workerId", "=", actor.id)),
        ])
      )
      .orderBy("id", "desc")
      .limit(100)
      .execute();
    const earned = await db
      .selectFrom("ledgerEntries")
      .select(sql<number>`coalesce(sum(amount_kobo), 0)::int`.as("n"))
      .where("userId", "=", actor.id)
      .where("kind", "=", "job_earning")
      .executeTakeFirstOrThrow();
    return {
      posted: await buildCards(posted, actor),
      working: await buildCards(working, actor),
      earnedKobo: earned.n,
    } satisfies OutputType;
  });
}
