import { randomUUID } from "crypto";
import { upload } from "@floot/storage";
import { HttpError } from "../../helpers/HttpError";
import { runEndpoint } from "../../helpers/runEndpoint";
import { schema, type OutputType } from "./logo_upload_POST.schema";

// A sponsor's logo or picture. The browser shrinks it to a small JPEG, then uploads it straight to storage into the
// member's own folder; the sponsorship request later checks the file really arrived.
export async function handle(request: Request) {
  return runEndpoint(request, { rule: "any", schema }, async (actor, input) => {
    const photoKey = `sponsors/${actor.id}/${randomUUID()}.jpg`;
    const res = await upload({ visibility: "public", filename: photoKey, contentType: "image/jpeg", sizeBytes: input.sizeBytes });
    if (!res.ok) throw new HttpError(500, "Could not start the upload. Please try again.");
    return { presignedUrl: res.presignedUrl, headers: res.headers, photoKey } satisfies OutputType;
  });
}
