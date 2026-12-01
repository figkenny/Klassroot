import { db } from "../../helpers/db";
import { HttpError } from "../../helpers/HttpError";
import { logAudit } from "../../helpers/logAudit";
import { runEndpoint } from "../../helpers/runEndpoint";
import { schema, type OutputType } from "./news_save_POST.schema";

// Creates or edits an announcement. Publishing a draft for the first time sets its date to now.
export async function handle(request: Request) {
  return runEndpoint(request, { rule: "admin", schema }, async (actor, input) => {
    const id = await db.transaction().execute(async (trx) => {
      if (input.id) {
        const cur = await trx.selectFrom("newsPosts").select(["id", "published"]).where("id", "=", input.id).forUpdate().executeTakeFirst();
        if (!cur) throw new HttpError(404, "Post not found");
        await trx
          .updateTable("newsPosts")
          .set({
            title: input.title,
            body: input.body,
            category: input.category,
            pinned: input.pinned,
            published: input.published,
            ...(input.imageUrl !== undefined ? { imageUrl: input.imageUrl || null } : {}),
            ...(input.published && !cur.published ? { publishedAt: new Date() } : {}),
            updatedAt: new Date(),
          })
          .where("id", "=", cur.id)
          .execute();
        await logAudit(trx, { actorId: actor.id, action: "news.updated", targetType: "news", targetId: cur.id, detail: input.title });
        return cur.id;
      }
      const row = await trx
        .insertInto("newsPosts")
        .values({ title: input.title, body: input.body, category: input.category, pinned: input.pinned, published: input.published, imageUrl: input.imageUrl || null, createdBy: actor.id })
        .returning("id")
        .executeTakeFirstOrThrow();
      await logAudit(trx, { actorId: actor.id, action: input.published ? "news.published" : "news.drafted", targetType: "news", targetId: row.id, detail: input.title });
      return row.id;
    });
    return { id } satisfies OutputType;
  });
}
