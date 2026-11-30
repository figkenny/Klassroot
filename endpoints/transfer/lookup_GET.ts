import { sql } from "kysely";
import { accountState } from "../../helpers/accountStatus";
import { db } from "../../helpers/db";
import { HttpError } from "../../helpers/HttpError";
import { runEndpoint } from "../../helpers/runEndpoint";
import { cleanEmail, maskedName } from "../../helpers/transferRules";
import { schema, type OutputType } from "./lookup_GET.schema";

const NOT_FOUND = "We couldn't find an active member with that email.";

// Before sending money, the sender checks who they are about to pay. Only a shortened name is shown,
// and lookups are limited so the form can't be used to find out who is registered.
export async function handle(request: Request) {
  return runEndpoint(request, { rule: "any", schema }, async (actor, input) => {
    const recent = await db
      .selectFrom("transferLookups")
      .select(sql<number>`count(*)::int`.as("n"))
      .where("userId", "=", actor.id)
      .where("createdAt", ">", new Date(Date.now() - 3600_000))
      .executeTakeFirstOrThrow();
    if (recent.n >= 30) throw new HttpError(429, "Too many lookups. Please try again in a while.");
    await db.insertInto("transferLookups").values({ userId: actor.id }).execute();

    const u = await db
      .selectFrom("users")
      .select(["id", "displayName", "role", "suspendedUntil", "removedAt"])
      .where(sql`lower(email)`, "=", cleanEmail(input.email))
      .executeTakeFirst();
    if (!u || u.role === "admin" || accountState(u) !== "active") throw new HttpError(404, NOT_FOUND);
    if (u.id === actor.id) throw new HttpError(400, "That's your own email. Enter your friend's email.");
    return { name: maskedName(u.displayName) } satisfies OutputType;
  });
}
