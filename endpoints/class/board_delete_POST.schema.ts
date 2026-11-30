import { z } from "zod";
import { apiCall } from "../../helpers/apiCall";

export const schema = z
  .object({ postId: z.number().int().positive().optional(), commentId: z.number().int().positive().optional() })
  .refine((v) => !!v.postId !== !!v.commentId, { message: "Choose a post or a comment" });

export type InputType = z.infer<typeof schema>;
export type OutputType = { ok: true };

export const postBoardDelete = (body: InputType) => apiCall<OutputType>("POST", "class/board_delete", schema.parse(body));