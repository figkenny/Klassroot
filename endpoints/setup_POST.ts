import { timingSafeEqual } from "crypto";
import { db } from "../helpers/db";
import { HttpError } from "../helpers/HttpError";
import { runEndpoint } from "../helpers/runEndpoint";
import { schema, type OutputType } from "./setup_POST.schema";

// One-time owner setup: the first logged-in user who knows ADMIN_SETUP_KEY becomes admin.
// Once any admin exists this endpoint refuses everyone.
export async function handle(request: Request) {
  return runEndpoint(request, { rule: "any", schema }, async (actor, input) => {
    const expected = process.env.ADMIN_SETUP_KEY;
    if (!expected) throw new HttpError(500, "ADMIN_SETUP_KEY is not set");

    const a = Buffer.from(input.setupKey);
    const b = Buffer.from(expected);
    if (a.length !== b.length || !timingSafeEqual(a, b)) {
      throw new HttpError(403, "Incorrect setup key");
    }

    await db.transaction().execute(async (trx) => {
      const existing = await trx
        .selectFrom("users")
        .select("id")
        .where("role", "=", "admin")
        .limit(1)
        .forUpdate()
        .executeTakeFirst();
      if (existing) throw new HttpError(409, "An admin already exists");
      await trx.updateTable("users").set({ role: "admin" }).where("id", "=", actor.id).execute();
    });
    return { ok: true } satisfies OutputType;
  });
}