import { db } from "../../helpers/db";
import { runEndpoint } from "../../helpers/runEndpoint";
import type { OutputType } from "./finance_team_GET.schema";

export async function handle(request: Request) {
  return runEndpoint(request, { rule: "admin" }, async () => {
    const rows = await db
      .selectFrom("financeTeam")
      .innerJoin("users", "users.id", "financeTeam.userId")
      .select(["financeTeam.userId", "users.displayName as name", "users.email", "financeTeam.role", "financeTeam.createdAt"])
      .orderBy("financeTeam.createdAt")
      .execute();
    return {
      items: rows
        .map((r) => ({
          userId: r.userId,
          name: r.name,
          email: r.email,
          role: r.role === "head" ? ("head" as const) : ("member" as const),
          since: new Date(r.createdAt).toISOString(),
        }))
        .sort((a, b) => (a.role === b.role ? 0 : a.role === "head" ? -1 : 1)),
    } satisfies OutputType;
  });
}
