import { randomUUID } from "crypto";
import { upload } from "@floot/storage";
import { HttpError } from "../../helpers/HttpError";
import { runEndpoint } from "../../helpers/runEndpoint";
import { schema, type OutputType } from "./proof_upload_POST.schema";

// Step 1 of submitting a screenshot: a one-time upload link. Screenshots are private:
// only the worker, the task's employer and admins can ever see them.
export async function handle(request: Request) {
  return runEndpoint(request, { rule: "worker", schema }, async (actor, input) => {
    const photoKey = `proofs/${actor.id}/${randomUUID()}.jpg`;
    const res = await upload({
      visibility: "private",
      filename: photoKey,
      contentType: "image/jpeg",
      sizeBytes: input.sizeBytes,
    });
    if (!res.ok) throw new HttpError(500, "Could not start the upload. Please try again.");
    return { presignedUrl: res.presignedUrl, headers: res.headers, photoKey } satisfies OutputType;
  });
}