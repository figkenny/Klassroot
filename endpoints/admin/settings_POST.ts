import { db } from "../../helpers/db";
import { runEndpoint } from "../../helpers/runEndpoint";
import { schema, type OutputType } from "./settings_POST.schema";

export async function handle(request: Request) {
  return runEndpoint(request, { rule: "admin", schema }, async (_actor, input) => {
    await db
      .insertInto("appSettings")
      .values({ key: "payment_instructions", value: input.paymentInstructions })
      .onConflict((oc) => oc.column("key").doUpdateSet({ value: input.paymentInstructions }))
      .execute();
    return { ok: true } satisfies OutputType;
  });
}