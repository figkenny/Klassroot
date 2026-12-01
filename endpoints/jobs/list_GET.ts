import { db } from "../../helpers/db";
import { buildCards } from "../../helpers/jobCards";
import { settleDueJobs } from "../../helpers/jobsEngine";
import { runEndpoint } from "../../helpers/runEndpoint";
import { schema, type OutputType } from "./list_GET.schema";

const PAGE = 20;

// Open jobs anyone can bid on, newest first.
export async function handle(request: Request) {
  return runEndpoint(request, { rule: "any", schema }, async (actor, input) => {
    await settleDueJobs();
    let q = db.selectFrom("jobs").select("id").where("status", "=", "open");
    if (input.category) q = q.where("category", "=", input.category);
    if (input.q) {
      const like = `%${input.q.replace(/[%_\\]/g, "")}%`;
      q = q.where((eb) => eb.or([eb("title", "ilike", like), eb("description", "ilike", like)]));
    }
    const rows = await q
      .orderBy("id", "desc")
      .limit(PAGE + 1)
      .offset((input.page ?? 0) * PAGE)
      .execute();
    const jobs = await buildCards(rows.slice(0, PAGE), actor);
    return { jobs, hasMore: rows.length > PAGE } satisfies OutputType;
  });
}
