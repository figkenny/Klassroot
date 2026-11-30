import { z } from "zod";
import { apiCall } from "../../helpers/apiCall";

export const schema = z.object({
  prompt: z.string().trim().min(5).max(600),
  look: z.string().trim().max(1000).default(""),
  wide: z.boolean().default(true), // 16:9 picture
  better: z.boolean().default(false), // the better (about 3x dearer) picture model
});

export type InputType = z.input<typeof schema>;
export type OutputType = { dataUrl: string; credits: number };

export const postVideoImage = (body: InputType) => apiCall<OutputType>("POST", "admin/video_image", schema.parse(body));
