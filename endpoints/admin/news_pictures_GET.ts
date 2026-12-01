import { db } from "../../helpers/db";
import { runEndpoint } from "../../helpers/runEndpoint";
import type { OutputType } from "./news_pictures_GET.schema";

// Admin only: the pictures the admin has uploaded for News, newest first.
export async function handle(request: Request) {
  return runEndpoint(request, { rule: "admin" }, async () => {
    const rows = await db.selectFrom("newsPictures").select(["id", "url", "name", "createdAt"]).orderBy("id", "desc").limit(200).execute();
    return { items: rows.map((r) => ({ id: r.id, url: r.url, name: r.name, createdAt: new Date(r.createdAt).toISOString() })) } satisfies OutputType;
  });
}
