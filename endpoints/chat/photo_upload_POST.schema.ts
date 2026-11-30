import { z } from "zod";
import { apiCall } from "../../helpers/apiCall";

export const MAX_PHOTO_BYTES = 8 * 1024 * 1024;

export const schema = z.object({
  sizeBytes: z.number().int().positive().max(MAX_PHOTO_BYTES, "Photo is too large"),
});

export type InputType = z.infer<typeof schema>;
export type OutputType = {
  presignedUrl: string;
  headers: Record<string, string>;
  photoKey: string;
};

export const postChatPhotoUpload = (body: InputType) =>
  apiCall<OutputType>("POST", "chat/photo_upload", schema.parse(body));