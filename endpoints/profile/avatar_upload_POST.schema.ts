import { z } from "zod";
import { apiCall } from "../../helpers/apiCall";

export const MAX_AVATAR_BYTES = 1024 * 1024;

export const schema = z.object({
  sizeBytes: z.number().int().positive().max(MAX_AVATAR_BYTES, "Picture is too large"),
});

export type InputType = z.infer<typeof schema>;
export type OutputType = { presignedUrl: string; headers: Record<string, string>; photoKey: string };

export const postAvatarUpload = (body: InputType) =>
  apiCall<OutputType>("POST", "profile/avatar_upload", schema.parse(body));