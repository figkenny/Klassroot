import { sql } from "kysely";
import { db } from "../../helpers/db";
import { runEndpoint } from "../../helpers/runEndpoint";
import type { OutputType } from "./aliases_GET.schema";

// Admin: everyone who currently has a private identity.
export async function handle(request: Request) {
  return runEndpoint(request, { rule: "admin" }, async () => {
    const rows = await db
      .selectFrom("staffAliases")
      .innerJoin("users", "users.id", "staffAliases.userId")
      .select([
        "staffAliases.userId",
        "users.displayName as name",
        "users.email",
        "staffAliases.alias",
        sql<boolean>`exists (select 1 from support_agents s where s.user_id = users.id)`.as("isAgent"),
        sql<boolean>`exists (select 1 from finance_team f where f.user_id = users.id)`.as("isFinance"),
      ])
      .orderBy("staffAliases.createdAt", "desc")
      .limit(200)
      .execute();
    return { items: rows } satisfies OutputType;
  });
}
