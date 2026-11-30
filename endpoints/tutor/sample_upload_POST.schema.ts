import { z } from "zod";
import { apiCall } from "../../helpers/apiCall";
import { SAMPLE_FILE_TYPES } from "../../helpers/studyRules";

export const schema = z
  .object({ fileType: z.enum(["pdf", "mp4", "webm", "mov"]), sizeBytes: z.number().int().positive() })
  .refine((v) => v.sizeBytes <= SAMPLE_FILE_TYPES[v.fileType].maxBytes, {
    message: "That file is too large (PDF up to 10 MB, video up to 100 MB)",
    path: ["sizeBytes"],
  });
export type InputType = z.infer<typeof schema>;
export type OutputType = { presignedUrl: string; headers: Record<string, string>; sampleKey: string };
export const postSampleUpload = (body: InputType) => apiCall<OutputType>("POST", "tutor/sample_upload", schema.parse(body));