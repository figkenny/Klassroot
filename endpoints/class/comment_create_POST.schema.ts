import { z } from "zod";
import { apiCall } from "../../helpers/apiCall";

export const schema = z.object({
  postId: z.number().int().positive(),
  body: z.string().trim().min(1, "Write a comment").max(1000, "That comment is too long"),
});

export type InputType = z.infer<typeof schema>;
export type OutputType = { id: number };

export const postClassComment = (body: InputType) => apiCall<OutputType>("POST", "class/comment_create", schema.parse(body));