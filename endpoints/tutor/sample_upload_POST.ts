import { randomUUID } from "crypto";
import { upload } from "@floot/storage";
import { db } from "../../helpers/db";
import { HttpError } from "../../helpers/HttpError";
import { runEndpoint } from "../../helpers/runEndpoint";
import { SAMPLE_FILE_TYPES } from "../../helpers/studyRules";
import { isApprovedTutor } from "../../helpers/tutorAccess";
import { schema, type OutputType } from "./sample_upload_POST.schema";

// A private upload slot for the tutor's own teaching sample (PDF or video).
export async function handle(request: Request) {
  return runEndpoint(request, { rule: "any", schema }, async (actor, input) => {
    if (!(await isApprovedTutor(actor.id))) throw new HttpError(403, "Only approved tutors can upload a teaching sample.");
    void db;
    const sampleKey = `tutor-sample/${actor.id}/${randomUUID()}.${input.fileType}`;
    const res = await upload({ visibility: "private", filename: sampleKey, contentType: SAMPLE_FILE_TYPES[input.fileType].mime, sizeBytes: input.sizeBytes });
    if (!res.ok) throw new HttpError(500, "Could not start the upload. Please try again.");
    return { presignedUrl: res.presignedUrl, headers: res.headers, sampleKey } satisfies OutputType;
  });
}