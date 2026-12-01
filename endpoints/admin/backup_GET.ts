import { sql } from "kysely";
import { db } from "../../helpers/db";
import { logAudit } from "../../helpers/logAudit";
import { runEndpoint } from "../../helpers/runEndpoint";
import type { OutputType } from "./backup_GET.schema";

// Never exported: anything that could be used to log in as someone, plus secrets.
const SKIP = new Set(["sessions", "user_passwords", "password_resets", "login_attempts", "admin_secrets"]);

// Admin only: a copy of the whole database as JSON, to keep safe or to move Klassroot somewhere else.
export async function handle(request: Request) {
  return runEndpoint(request, { rule: "admin" }, async (actor) => {
    const names = await sql<{ name: string }>`
      select table_name::text as name from information_schema.tables
      where table_schema = 'public' and table_type = 'BASE TABLE' order by 1`.execute(db);
    const tables: Record<string, unknown[]> = {};
    for (const { name } of names.rows) {
      if (SKIP.has(name) || !/^[a-z0-9_]+$/.test(name)) continue;
      const r = await sql<{ rows: unknown[] }>`select coalesce(jsonb_agg(to_jsonb(t)), '[]'::jsonb) as rows from ${sql.table(name)} t`.execute(db);
      tables[name] = r.rows[0]?.rows ?? [];
    }
    await logAudit(db, { actorId: actor.id, action: "database_backup_downloaded", targetType: "database", targetId: "all", detail: `${Object.keys(tables).length} tables` });
    return { exportedAt: new Date().toISOString(), tables } satisfies OutputType;
  });
}
