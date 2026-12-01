import { randomUUID } from "crypto";
import { upload } from "@floot/storage";
import { VIDEO_TYPES } from "../../helpers/classroomRules";
import { HttpError } from "../../helpers/HttpError";
import { runEndpoint } from "../../helpers/runEndpoint";
import { isApprovedTutor } from "../../helpers/tutorAccess";
import { schema, type OutputType } from "./video_upload_POST.schema";

// Lesson videos are private: only paying students, the creator and admins ever get a playable link.
export async function handle(request: Request) {
  return runEndpoint(request, { rule: "any", schema }, async (actor, input) => {
    if (actor.role !== "admin" && !(await isApprovedTutor(actor.id))) {
      throw new HttpError(403, "Only approved tutors can upload course videos.");
    }
    const videoKey = `course-video/${actor.id}/${randomUUID()}.${input.fileType}`;
    const res = await upload({
      visibility: "private",
      filename: videoKey,
      contentType: VIDEO_TYPES[input.fileType],
      sizeBytes: input.sizeBytes,
    });
    if (!res.ok) throw new HttpError(500, "Could not start the upload. Please try again.");
    return { presignedUrl: res.presignedUrl, headers: res.headers, videoKey } satisfies OutputType;
  });
}