import { z } from "zod";
import { apiCall } from "../../helpers/apiCall";
import { MAX_CV_BYTES } from "../../helpers/classroomRules";

export const schema = z.object({
  sizeBytes: z.number().int().positive().max(MAX_CV_BYTES, "CV must be 5 MB or smaller"),
  fileType: z.enum(["pdf", "doc", "docx"]),
});

export type InputType = z.infer<typeof schema>;
export type OutputType = { presignedUrl: string; headers: Record<string, string>; cvKey: string };

export const postCvUpload = (body: InputType) => apiCall<OutputType>("POST", "tutor/cv_upload", schema.parse(body));