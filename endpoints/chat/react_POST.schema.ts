import { z } from "zod";
import { apiCall } from "../../helpers/apiCall";
import { CHAT_REACTIONS, type ChatMessage } from "../../helpers/chatTypes";

// Either person in the conversation can react. Sending the same reaction again removes it; a different one replaces it.
export const schema = z.object({
  messageId: z.number().int().positive(),
  emoji: z.enum(CHAT_REACTIONS),
});
export type InputType = z.infer<typeof schema>;
export type OutputType = { message: ChatMessage };

export const postChatReact = (body: InputType) => apiCall<OutputType>("POST", "chat/react", schema.parse(body));
