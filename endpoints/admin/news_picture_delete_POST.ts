import { remove } from "@floot/storage";
import { db } from "../../helpers/db";
import { HttpError } from "../../helpers/HttpError";
import { logAudit } from "../../helpers/logAudit";
import { runEndpoint } from "../../helpers/runEndpoint";
import { schema, type OutputType } from "./news_picture_delete_POST.schema";

// Admin only. Removes an uploaded picture from the library and takes it off any post that was using it.
export async function handle(request: Request) {
  return runEndpoint(request, { rule: "admin", schema }, async (actor, input) => {
    let storageKey = "";
    const removedFromPosts = await db.transaction().execute(async (trx) => {
      const pic = await trx.selectFrom("newsPictures").select(["id", "url", "storageKey"]).where("id", "=", input.id).forUpdate().executeTakeFirst();
      if (!pic) throw new HttpError(404, "Picture not found");
      storageKey = pic.storageKey;
      const upd = await trx.updateTable("newsPosts").set({ imageUrl: null, updatedAt: new Date() }).where("imageUrl", "=", pic.url).executeTakeFirst();
      await trx.deleteFrom("newsPictures").where("id", "=", pic.id).execute();
      await logAudit(trx, { actorId: actor.id, action: "news.picture_removed", targetType: "news_picture", targetId: pic.id, detail: pic.url });
      return Number(upd.numUpdatedRows ?? 0);
    });
    // Purge the file itself. The records are already gone, so a storage hiccup must not undo them: log it and carry on.
    let purged = true;
    try {
      const res = await remove({ visibility: "public", filename: storageKey });
      if (!res.ok) throw new Error(res.error.message);
    } catch (e) {
      purged = false;
      console.error("news picture purge failed", storageKey, e);
    }
    return { ok: true, removedFromPosts, purged } satisfies OutputType;
  });
}
