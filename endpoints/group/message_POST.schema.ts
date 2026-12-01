import { z } from "zod";
import { apiCall } from "../../helpers/apiCall";
import type { GroupMessage } from "../../helpers/groupTypes";

// Edit (own message, within 24 hours) or delete (own message; a group admin can delete anyone's).
export const schema = z.object({
  messageId: z.number().int().positive(),
  action: z.enum(["edit", "delete"]),
  body: z.string().trim().max(2000, "Message is too long").optional(),
});
export type InputType = z.infer<typeof schema>;
export type OutputType = { message: GroupMessage };

export const postGroupMessage = (body: InputType) => apiCall<OutputType>("POST", "group/message", schema.parse(body));
