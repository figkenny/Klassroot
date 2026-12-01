import { randomUUID } from "crypto";
import { upload } from "@floot/storage";
import { HttpError } from "../../helpers/HttpError";
import { runEndpoint } from "../../helpers/runEndpoint";
import { schema, type OutputType } from "./news_picture_upload_POST.schema";

// Admin only. The browser shrinks the picture to a JPEG, then uploads it straight to storage with this one-time slot.
export async function handle(request: Request) {
  return runEndpoint(request, { rule: "admin", schema }, async (_actor, input) => {
    const photoKey = `news/${randomUUID()}.jpg`;
    const res = await upload({ visibility: "public", filename: photoKey, contentType: "image/jpeg", sizeBytes: input.sizeBytes });
    if (!res.ok) throw new HttpError(500, "Could not start the upload. Please try again.");
    return { presignedUrl: res.presignedUrl, headers: res.headers, photoKey } satisfies OutputType;
  });
}
