import { randomUUID } from "crypto";
import { upload } from "@floot/storage";
import { HttpError } from "../../helpers/HttpError";
import { runEndpoint } from "../../helpers/runEndpoint";
import { schema, type OutputType } from "./video_upload_POST.schema";

// Admin only. The browser builds the MP4 itself, then sends it straight to storage with this one-time slot.
export async function handle(request: Request) {
  return runEndpoint(request, { rule: "admin", schema }, async (_actor, input) => {
    const videoKey = `studio/${randomUUID()}.mp4`;
    const res = await upload({ visibility: "public", filename: videoKey, contentType: "video/mp4", sizeBytes: input.sizeBytes });
    if (!res.ok) throw new HttpError(500, "Could not start the upload. Please try again.");
    return { presignedUrl: res.presignedUrl, headers: res.headers, videoKey } satisfies OutputType;
  });
}
