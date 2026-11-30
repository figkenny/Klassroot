import { randomUUID } from "crypto";
import { upload } from "@floot/storage";
import { HttpError } from "../../helpers/HttpError";
import { runEndpoint } from "../../helpers/runEndpoint";
import { schema, type OutputType } from "./video_upload_POST.schema";

const EXT = { "video/mp4": "mp4", "video/webm": "webm", "video/quicktime": "mov" } as const;

// Step 1 of sending a video (in a chat or a group): a one-time upload link. The video goes straight from the phone to storage.
export async function handle(request: Request) {
  return runEndpoint(request, { rule: "any", schema }, async (actor, input) => {
    const videoKey = `chat/${actor.id}/${randomUUID()}.${EXT[input.contentType]}`;
    const res = await upload({ visibility: "private", filename: videoKey, contentType: input.contentType, sizeBytes: input.sizeBytes });
    if (!res.ok) throw new HttpError(500, "Could not start the video upload");
    return { presignedUrl: res.presignedUrl, headers: res.headers, videoKey } satisfies OutputType;
  });
}
