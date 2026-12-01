import { z } from "zod";
import { apiCall } from "../../helpers/apiCall";
import type { ChatMessage } from "../../helpers/chatTypes";

// Only the person who wrote a message can change its text, and only within 24 hours.
export const schema = z.object({
  messageId: z.number().int().positive(),
  body: z.string().trim().min(1, "A message can't be empty").max(2000, "Message is too long"),
});
export type InputType = z.infer<typeof schema>;
export type OutputType = { message: ChatMessage };

export const postChatEdit = (body: InputType) => apiCall<OutputType>("POST", "chat/edit", schema.parse(body));
