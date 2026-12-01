import { z } from "zod";
import { apiCall } from "../../helpers/apiCall";
import { NEWS_CATEGORIES } from "../../helpers/newsRules";

export const schema = z.object({
  videoKey: z.string().regex(/^studio\/[0-9a-f-]{36}\.mp4$/, "Invalid video"),
  title: z.string().trim().min(3, "Give the post a title").max(140),
  body: z.string().trim().min(5, "Write a short message to go with the video").max(4000),
  category: z.enum(NEWS_CATEGORIES).default("news"),
  pinned: z.boolean().default(false),
  imageUrl: z.string().trim().max(500).optional(), // optional cover picture (a hosted /_cdn/ path)
});

export type InputType = z.input<typeof schema>;
export type OutputType = { id: number; url: string };

export const postVideoPublish = (body: InputType) => apiCall<OutputType>("POST", "admin/video_publish", schema.parse(body));
