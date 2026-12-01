import { z } from "zod";
import { apiCall } from "../../helpers/apiCall";

export const MAX_NEWS_PICTURE_BYTES = 3 * 1024 * 1024;

export const schema = z.object({
  sizeBytes: z.number().int().positive().max(MAX_NEWS_PICTURE_BYTES, "Picture is too large (3 MB at most)"),
});

export type InputType = z.infer<typeof schema>;
export type OutputType = { presignedUrl: string; headers: Record<string, string>; photoKey: string };

export const postNewsPictureUpload = (body: InputType) => apiCall<OutputType>("POST", "admin/news_picture_upload", schema.parse(body));
