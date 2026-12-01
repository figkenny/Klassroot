import { randomUUID } from "crypto";
import { upload } from "@floot/storage";
import { CV_TYPES } from "../../helpers/classroomRules";
import { HttpError } from "../../helpers/HttpError";
import { runEndpoint } from "../../helpers/runEndpoint";
import { schema, type OutputType } from "./cv_upload_POST.schema";

// A CV is private: only the applicant and admins can ever open it.
export async function handle(request: Request) {
  return runEndpoint(request, { rule: "worker", schema }, async (actor, input) => {
    const cvKey = `cv/${actor.id}/${randomUUID()}.${input.fileType}`;
    const res = await upload({
      visibility: "private",
      filename: cvKey,
      contentType: CV_TYPES[input.fileType],
      sizeBytes: input.sizeBytes,
    });
    if (!res.ok) throw new HttpError(500, "Could not start the upload. Please try again.");
    return { presignedUrl: res.presignedUrl, headers: res.headers, cvKey } satisfies OutputType;
  });
}