import { z } from "zod";
import { apiCall } from "../../helpers/apiCall";

export const MAX_PROOF_BYTES = 4 * 1024 * 1024;

export const schema = z.object({
  sizeBytes: z.number().int().positive().max(MAX_PROOF_BYTES, "Screenshot is too large"),
});

export type InputType = z.infer<typeof schema>;
export type OutputType = { presignedUrl: string; headers: Record<string, string>; photoKey: string };

export const postProofUpload = (body: InputType) =>
  apiCall<OutputType>("POST", "worker/proof_upload", schema.parse(body));