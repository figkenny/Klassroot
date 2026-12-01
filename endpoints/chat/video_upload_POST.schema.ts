import { z } from "zod";
import { apiCall } from "../../helpers/apiCall";

export const MAX_VIDEO_BYTES = 40 * 1024 * 1024;
export const MAX_VIDEO_SECONDS = 90;

export const schema = z.object({
  sizeBytes: z.number().int().positive().max(MAX_VIDEO_BYTES, "Video is too large (40 MB at most)"),
  contentType: z.enum(["video/mp4", "video/webm", "video/quicktime"]),
});

export type InputType = z.infer<typeof schema>;
export type OutputType = { presignedUrl: string; headers: Record<string, string>; videoKey: string };

export const postChatVideoUpload = (body: InputType) => apiCall<OutputType>("POST", "chat/video_upload", schema.parse(body));
