import { z } from "zod";
import { apiCall } from "../../helpers/apiCall";
import { MAX_VIDEO_BYTES } from "../../helpers/classroomRules";

export const schema = z.object({
  sizeBytes: z.number().int().positive().max(MAX_VIDEO_BYTES, "Video must be 100 MB or smaller"),
  fileType: z.enum(["mp4", "webm", "mov"]),
});

export type InputType = z.infer<typeof schema>;
export type OutputType = { presignedUrl: string; headers: Record<string, string>; videoKey: string };

export const postVideoUpload = (body: InputType) => apiCall<OutputType>("POST", "course/video_upload", schema.parse(body));