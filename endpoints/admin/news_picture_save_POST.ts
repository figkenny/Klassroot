import { getInfo, getUrl } from "@floot/storage";
import { db } from "../../helpers/db";
import { HttpError } from "../../helpers/HttpError";
import { logAudit } from "../../helpers/logAudit";
import { runEndpoint } from "../../helpers/runEndpoint";
import { MAX_NEWS_PICTURE_BYTES } from "./news_picture_upload_POST.schema";
import { schema, type OutputType } from "./news_picture_save_POST.schema";

// Admin only. Adds an uploaded picture to the news picture library once it has really arrived in storage.
export async function handle(request: Request) {
  return runEndpoint(request, { rule: "admin", schema }, async (actor, input) => {
    const info = await getInfo({ visibility: "public", filename: input.photoKey });
    if (!info.ok || !info.exists) throw new HttpError(400, "The picture didn't finish uploading. Please try again.");
    if (info.sizeBytes > MAX_NEWS_PICTURE_BYTES) throw new HttpError(400, "That picture is too large.");
    const res = await getUrl({ visibility: "public", filename: input.photoKey });
    if (!res.ok) throw new HttpError(400, "The picture didn't finish uploading. Please try again.");
    const row = await db
      .insertInto("newsPictures")
      .values({ url: res.url, storageKey: input.photoKey, name: input.name, createdBy: actor.id })
      .returning("id")
      .executeTakeFirstOrThrow();
    await logAudit(db, { actorId: actor.id, action: "news.picture_added", targetType: "news_picture", targetId: row.id, detail: input.name || input.photoKey });
    return { id: row.id, url: res.url } satisfies OutputType;
  });
}
