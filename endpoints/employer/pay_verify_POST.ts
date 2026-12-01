import { confirmPaystackDeposit } from "../../helpers/confirmPaystackDeposit";
import { db } from "../../helpers/db";
import { runEndpoint } from "../../helpers/runEndpoint";
import { schema, type OutputType } from "./pay_verify_POST.schema";

// Called by the payment return page. Only works for the logged-in person's own deposits.
export async function handle(request: Request) {
  return runEndpoint(request, { rule: "any", schema }, async (actor, input) => {
    const own = await db
      .selectFrom("deposits")
      .select("id")
      .where("reference", "=", input.reference)
      .where("userId", "=", actor.id)
      .executeTakeFirst();
    if (!own) return { status: "unknown" } satisfies OutputType;
    return { status: await confirmPaystackDeposit(input.reference) } satisfies OutputType;
  });
}
