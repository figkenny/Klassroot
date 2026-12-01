import { z } from "zod";
import { apiCall } from "../../helpers/apiCall";
import { JOB_FILE_TYPES, MAX_JOB_FILE_BYTES } from "../../helpers/jobRules";

export const schema = z.object({
  jobId: z.number().int().positive(),
  fileType: z.enum(Object.keys(JOB_FILE_TYPES) as [keyof typeof JOB_FILE_TYPES, ...(keyof typeof JOB_FILE_TYPES)[]]),
  sizeBytes: z.number().int().positive().max(MAX_JOB_FILE_BYTES, "The file must be 20 MB or smaller"),
});

export type InputType = z.infer<typeof schema>;
export type OutputType = { presignedUrl: string; headers: Record<string, string>; fileKey: string };

export const postJobUpload = (body: InputType) => apiCall<OutputType>("POST", "jobs/upload", schema.parse(body));
