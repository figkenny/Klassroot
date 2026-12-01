import { db } from "../../helpers/db";
import { runEndpoint } from "../../helpers/runEndpoint";
import type { OutputType } from "./audit_GET.schema";

// Read-only: audit rows are never edited or deleted through the app.
export async function handle(request: Request) {
  return runEndpoint(request, { rule: "admin" }, async () => {
    const rows = await db
      .selectFrom("auditLogs")
      .leftJoin("users", "users.id", "auditLogs.actorId")
      .select([
        "auditLogs.id",
        "auditLogs.action",
        "users.displayName as actorName",
        "auditLogs.targetType",
        "auditLogs.targetId",
        "auditLogs.detail",
        "auditLogs.createdAt",
      ])
      .orderBy("auditLogs.id", "desc")
      .limit(100)
      .execute();
    return {
      items: rows.map((r) => ({ ...r, createdAt: new Date(r.createdAt).toISOString() })),
    } satisfies OutputType;
  });
}