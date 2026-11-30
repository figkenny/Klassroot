import { randomUUID } from "crypto";
import { upload } from "@floot/storage";
import { HttpError } from "../../helpers/HttpError";
import { runEndpoint } from "../../helpers/runEndpoint";
import { schema, type OutputType } from "./photo_upload_POST.schema";

// Step 1 of sending a photo: hand the browser a one-time upload link. The photo
// bytes go straight from the phone to storage, never through this server.
export async function handle(request: Request) {
  return runEndpoint(request, { rule: "any", schema }, async (actor, input) => {
    const photoKey = `chat/${actor.id}/${randomUUID()}.jpg`;
    const res = await upload({
      visibility: "private",
      filename: photoKey,
      contentType: "image/jpeg",
      sizeBytes: input.sizeBytes,
    });
    if (!res.ok) throw new HttpError(500, "Could not start the photo upload");
    return { presignedUrl: res.presignedUrl, headers: res.headers, photoKey } satisfies OutputType;
  });
}