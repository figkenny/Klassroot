import { db } from "../../helpers/db";
import { HttpError } from "../../helpers/HttpError";
import { MAX_JOBS_PER_DAY } from "../../helpers/jobRules";
import { runEndpoint } from "../../helpers/runEndpoint";
import { schema, type OutputType } from "./create_POST.schema";

// Posting is free and holds no money. The price is only set aside (escrow) when the poster picks a worker.
export async function handle(request: Request) {
  return runEndpoint(request, { rule: "member", schema }, async (actor, input) => {
    const today = await db
      .selectFrom("jobs")
      .select((eb) => eb.fn.countAll<string>().as("n"))
      .where("posterId", "=", actor.id)
      .where("createdAt", ">", new Date(Date.now() - 24 * 3600_000))
      .executeTakeFirstOrThrow();
    if (Number(today.n) >= MAX_JOBS_PER_DAY) throw new HttpError(429, `You can post up to ${MAX_JOBS_PER_DAY} jobs a day.`);
    const row = await db
      .insertInto("jobs")
      .values({
        posterId: actor.id,
        title: input.title,
        description: input.description,
        category: input.category,
        priceKobo: input.priceKobo,
        neededBy: input.neededInDays ? new Date(Date.now() + input.neededInDays * 24 * 3600_000) : null,
      })
      .returning("id")
      .executeTakeFirstOrThrow();
    return { id: row.id } satisfies OutputType;
  });
}
