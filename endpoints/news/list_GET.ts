import { db } from "../../helpers/db";
import { asNewsCategory } from "../../helpers/newsRules";
import { runEndpoint } from "../../helpers/runEndpoint";
import { schema, type OutputType } from "./list_GET.schema";

// Published news and updates for every signed-in member. Pinned posts come first on the first page, then newest first.
export async function handle(request: Request) {
  return runEndpoint(request, { rule: "any", schema }, async (_actor, input) => {
    let q = db
      .selectFrom("newsPosts")
      .select(["id", "title", "body", "category", "pinned", "publishedAt", "imageUrl", "videoUrl"])
      .where("published", "=", true)
      .where("publishedAt", "<=", new Date());
    if (input.before) q = q.where("id", "<", input.before).where("pinned", "=", false);
    const rows = await q.orderBy("pinned", "desc").orderBy("id", "desc").limit(input.limit + 1).execute();
    const page = rows.slice(0, input.limit);
    return {
      items: page.map((r) => ({
        id: r.id,
        title: r.title,
        body: r.body,
        category: asNewsCategory(r.category),
        pinned: r.pinned,
        publishedAt: new Date(r.publishedAt).toISOString(),
        imageUrl: r.imageUrl,
        videoUrl: r.videoUrl,
      })),
      hasMore: rows.length > input.limit,
    } satisfies OutputType;
  });
}
