import { z } from "zod";
import { apiCall } from "../../helpers/apiCall";
import { MAX_VIDEO_BYTES } from "../../helpers/videoStudioRules";

export const schema = z.object({
  sizeBytes: z.number().int().positive().max(MAX_VIDEO_BYTES, "The video is larger than 100 MB. Choose a shorter length."),
});

export type InputType = z.infer<typeof schema>;
export type OutputType = { presignedUrl: string; headers: Record<string, string>; videoKey: string };

export const postVideoUpload = (body: InputType) => apiCall<OutputType>("POST", "admin/video_upload", schema.parse(body));
