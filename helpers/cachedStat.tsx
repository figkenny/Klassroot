import { db } from "./db";

// Backend only. Heavy totals (counting every member, adding up every payment) are worked out at most once per
// `ttlMs` and shared by every admin request in between. The saved copy lives in app_settings so it works across
// serverless instances. If anything about the cache fails, the number is simply worked out fresh.
export async function cachedStat<T>(key: string, ttlMs: number, compute: () => Promise<T>): Promise<T> {
  const settingKey = `stat_cache:${key}`;
  try {
    const row = await db.selectFrom("appSettings").select("value").where("key", "=", settingKey).executeTakeFirst();
    if (row) {
      const saved = JSON.parse(row.value) as { at: number; data: T };
      if (typeof saved.at === "number" && Date.now() - saved.at < ttlMs) return saved.data;
    }
  } catch {
    // fall through and compute
  }
  const data = await compute();
  try {
    const value = JSON.stringify({ at: Date.now(), data });
    await db
      .insertInto("appSettings")
      .values({ key: settingKey, value })
      .onConflict((oc) => oc.column("key").doUpdateSet({ value }))
      .execute();
  } catch {
    // caching is best effort
  }
  return data;
}
