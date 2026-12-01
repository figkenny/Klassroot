import { db } from "../../helpers/db";
import { HttpError } from "../../helpers/HttpError";
import { runEndpoint } from "../../helpers/runEndpoint";
import { MAX_ACTIVE_SERVICES } from "../../helpers/serviceRules";
import { schema, type OutputType } from "./create_POST.schema";

// Posting a service is free. Money moves only when someone hires it.
export async function handle(request: Request) {
  return runEndpoint(request, { rule: "member", schema }, async (actor, input) => {
    const n = await db
      .selectFrom("services")
      .select((eb) => eb.fn.countAll<string>().as("n"))
      .where("providerId", "=", actor.id)
      .where("active", "=", true)
      .executeTakeFirstOrThrow();
    if (Number(n.n) >= MAX_ACTIVE_SERVICES) throw new HttpError(429, `You can have up to ${MAX_ACTIVE_SERVICES} active services. Pause one first.`);
    const row = await db
      .insertInto("services")
      .values({ providerId: actor.id, title: input.title, description: input.description, category: input.category, priceKobo: input.priceKobo, deliveryHours: input.deliveryHours })
      .returning("id")
      .executeTakeFirstOrThrow();
    return { id: row.id } satisfies OutputType;
  });
}
