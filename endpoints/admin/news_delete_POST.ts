import { db } from "../../helpers/db";
import { logAudit } from "../../helpers/logAudit";
import { runEndpoint } from "../../helpers/runEndpoint";
import { schema, type OutputType } from "./news_delete_POST.schema";

export async function handle(request: Request) {
  return runEndpoint(request, { rule: "admin", schema }, async (actor, input) => {
    await db.transaction().execute(async (trx) => {
      const gone = await trx.deleteFrom("newsPosts").where("id", "=", input.id).returning("title").executeTakeFirst();
      if (gone) await logAudit(trx, { actorId: actor.id, action: "news.deleted", targetType: "news", targetId: input.id, detail: gone.title });
    });
    return { ok: true } satisfies OutputType;
  });
}
