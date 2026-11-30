import { randomUUID } from "crypto";
import { upload } from "@floot/storage";
import { db } from "../../helpers/db";
import { HttpError } from "../../helpers/HttpError";
import { JOB_FILE_TYPES } from "../../helpers/jobRules";
import { runEndpoint } from "../../helpers/runEndpoint";
import { schema, type OutputType } from "./upload_POST.schema";

// Only the chosen worker can upload the finished work, and only while the job is waiting for it.
export async function handle(request: Request) {
  return runEndpoint(request, { rule: "any", schema }, async (actor, input) => {
    const j = await db.selectFrom("jobs").select(["workerId", "status"]).where("id", "=", input.jobId).executeTakeFirst();
    if (!j || j.workerId !== actor.id || j.status !== "assigned") throw new HttpError(403, "You can't deliver work for this job.");
    const fileKey = `job-file/${input.jobId}/${actor.id}/${randomUUID()}.${input.fileType}`;
    const res = await upload({ visibility: "private", filename: fileKey, contentType: JOB_FILE_TYPES[input.fileType], sizeBytes: input.sizeBytes });
    if (!res.ok) throw new HttpError(500, "Could not start the upload. Please try again.");
    return { presignedUrl: res.presignedUrl, headers: res.headers, fileKey } satisfies OutputType;
  });
}
