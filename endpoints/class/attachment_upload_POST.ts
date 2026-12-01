import { randomUUID } from "crypto";
import { upload } from "@floot/storage";
import { getClassAccess } from "../../helpers/classroomAccess";
import { CLASS_PDF_MAX_BYTES, classFileMime } from "../../helpers/classroomRules";
import { HttpError } from "../../helpers/HttpError";
import { runEndpoint } from "../../helpers/runEndpoint";
import { requireApprovedTutor } from "../../helpers/tutorAccess";
import { schema, type OutputType } from "./attachment_upload_POST.schema";

// Only the class's own tutor can attach files. Files are private: nobody gets a permanent link.
export async function handle(request: Request) {
  return runEndpoint(request, { rule: "any", schema }, async (actor, input) => {
    const a = await getClassAccess(input.classId, actor.id, actor.role);
    if (!a.isTutor) throw new HttpError(403, "Only the tutor can attach files to this classroom.");
    await requireApprovedTutor(actor.id);
    if (input.fileType === "pdf" && input.sizeBytes > CLASS_PDF_MAX_BYTES) throw new HttpError(400, "A PDF must be 10 MB or smaller.");
    const fileKey = `class-file/${a.cls.id}/${actor.id}/${randomUUID()}.${input.fileType}`;
    const res = await upload({ visibility: "private", filename: fileKey, contentType: classFileMime(input.fileType), sizeBytes: input.sizeBytes });
    if (!res.ok) throw new HttpError(500, "Could not start the upload. Please try again.");
    return { presignedUrl: res.presignedUrl, headers: res.headers, fileKey } satisfies OutputType;
  });
}
