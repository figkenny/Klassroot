import { getInfo, getUrl } from "@floot/storage";
import { db } from "../../helpers/db";
import { HttpError } from "../../helpers/HttpError";
import { logAudit } from "../../helpers/logAudit";
import { runEndpoint } from "../../helpers/runEndpoint";
import { MAX_VIDEO_BYTES } from "../../helpers/videoStudioRules";
import { schema, type OutputType } from "./video_publish_POST.schema";

// Admin only. Posts an uploaded studio video to the Klassroot audience as an announcement (everyone sees it under News).
export async function handle(request: Request) {
  return runEndpoint(request, { rule: "admin", schema }, async (actor, input) => {
    const info = await getInfo({ visibility: "public", filename: input.videoKey });
    if (!info.ok || !info.exists) throw new HttpError(400, "The video didn't finish uploading. Please try again.");
    if (info.sizeBytes > MAX_VIDEO_BYTES) throw new HttpError(400, "That video is too large.");
    const res = await getUrl({ visibility: "public", filename: input.videoKey });
    if (!res.ok) throw new HttpError(400, "The video didn't finish uploading. Please try again.");
    const image = input.imageUrl && (input.imageUrl.startsWith("/_cdn/") || input.imageUrl.startsWith("https://")) ? input.imageUrl : null;
    const row = await db
      .insertInto("newsPosts")
      .values({ title: input.title, body: input.body, category: input.category, pinned: input.pinned, published: true, imageUrl: image, videoUrl: res.url, createdBy: actor.id })
      .returning("id")
      .executeTakeFirstOrThrow();
    await logAudit(db, { actorId: actor.id, action: "news.video_published", targetType: "news", targetId: row.id, detail: input.title });
    return { id: row.id, url: res.url } satisfies OutputType;
  });
}
