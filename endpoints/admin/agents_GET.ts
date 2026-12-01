import { sql } from "kysely";
import { db } from "../../helpers/db";
import { runEndpoint } from "../../helpers/runEndpoint";
import type { OutputType } from "./agents_GET.schema";

export async function handle(request: Request) {
  return runEndpoint(request, { rule: "admin" }, async () => {
    const rows = await db
      .selectFrom("supportAgents")
      .innerJoin("users", "users.id", "supportAgents.userId")
      .select([
        "supportAgents.userId",
        "users.displayName as name",
        "users.email",
        "supportAgents.createdAt",
        sql<number>`(select count(*)::int from support_tickets t where t.assigned_to = support_agents.user_id and t.status <> 'resolved')`.as("open"),
        sql<number>`(select count(*)::int from support_tickets t where t.assigned_to = support_agents.user_id and t.status = 'resolved')`.as("resolved"),
      ])
      .orderBy("supportAgents.createdAt")
      .execute();
    return {
      items: rows.map((r) => ({
        userId: r.userId,
        name: r.name,
        email: r.email,
        open: r.open,
        resolved: r.resolved,
        since: new Date(r.createdAt).toISOString(),
      })),
    } satisfies OutputType;
  });
}