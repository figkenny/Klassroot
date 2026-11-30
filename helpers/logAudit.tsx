import type { Kysely } from "kysely";
import type { DB } from "./schema";

// Backend only. Appends to the permanent audit trail (rows are only ever inserted).
export async function logAudit(
  conn: Pick<Kysely<DB>, "insertInto">,
  entry: { actorId: number | null; action: string; targetType?: string; targetId?: string | number; detail?: string }
): Promise<void> {
  await conn
    .insertInto("auditLogs")
    .values({
      actorId: entry.actorId,
      action: entry.action,
      targetType: entry.targetType ?? null,
      targetId: entry.targetId === undefined ? null : String(entry.targetId),
      detail: entry.detail ?? null,
    })
    .execute();
}