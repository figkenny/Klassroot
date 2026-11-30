import { db } from "../../helpers/db";
import { asNewsCategory } from "../../helpers/newsRules";
import { runEndpoint } from "../../helpers/runEndpoint";
import type { OutputType } from "./news_GET.schema";

// Every announcement, drafts included, newest first.
export async function handle(request: Request) {
  return runEndpoint(request, { rule: "admin" }, async () => {
    const rows = await db
      .selectFrom("newsPosts")
      .select(["id", "title", "body", "category", "pinned", "published", "publishedAt", "updatedAt", "imageUrl", "videoUrl"])
      .orderBy("id", "desc")
      .limit(200)
      .execute();
    return {
      items: rows.map((r) => ({
        ...r,
        category: asNewsCategory(r.category),
        publishedAt: new Date(r.publishedAt).toISOString(),
        updatedAt: new Date(r.updatedAt).toISOString(),
      })),
    } satisfies OutputType;
  });
}
