import { z } from "zod";
import { apiCall } from "../../helpers/apiCall";
import { CLASS_FILE_TYPES, MAX_VIDEO_BYTES } from "../../helpers/classroomRules";

export const schema = z.object({
  classId: z.number().int().positive(),
  fileType: z.enum(CLASS_FILE_TYPES),
  sizeBytes: z.number().int().positive().max(MAX_VIDEO_BYTES, "Files must be 100 MB or smaller"),
});

export type InputType = z.infer<typeof schema>;
export type OutputType = { presignedUrl: string; headers: Record<string, string>; fileKey: string };

export const postClassAttachmentUpload = (body: InputType) => apiCall<OutputType>("POST", "class/attachment_upload", schema.parse(body));
