import { z } from "zod";
import { apiCall } from "../../helpers/apiCall";

export const MAX_SPONSOR_LOGO_BYTES = 1024 * 1024;

export const schema = z.object({
  sizeBytes: z.number().int().positive().max(MAX_SPONSOR_LOGO_BYTES, "Picture is too large (1 MB at most)"),
});

export type InputType = z.infer<typeof schema>;
export type OutputType = { presignedUrl: string; headers: Record<string, string>; photoKey: string };

export const postSponsorLogoUpload = (body: InputType) => apiCall<OutputType>("POST", "sponsor/logo_upload", schema.parse(body));
