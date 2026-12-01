import { z } from "zod";
import { apiCall } from "../../helpers/apiCall";
import { NEWS_CATEGORIES } from "../../helpers/newsRules";

export const schema = z.object({
  id: z.number().int().positive().optional(), // omit to create a new post
  title: z.string().trim().min(3, "Give the post a title").max(140),
  body: z.string().trim().min(5, "Write the message").max(4000),
  category: z.enum(NEWS_CATEGORIES).default("news"),
  pinned: z.boolean().default(false),
  published: z.boolean().default(true),
  // A picture shown with the post (a hosted /_cdn/ path or https link). Omit to leave it as it is; send "" to remove it.
  imageUrl: z
    .string()
    .trim()
    .max(500)
    .refine((v) => v === "" || v.startsWith("/_cdn/") || v.startsWith("https://"), "Use a hosted picture")
    .optional(),
});

export type InputType = z.input<typeof schema>;
export type OutputType = { id: number };

export const postNewsSave = (body: InputType) => apiCall<OutputType>("POST", "admin/news_save", schema.parse(body));
