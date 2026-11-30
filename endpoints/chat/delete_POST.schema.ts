import { z } from "zod";
import { apiCall } from "../../helpers/apiCall";
import type { ChatMessage } from "../../helpers/chatTypes";

// Deleting removes the message for both people. Only the person who wrote it can delete it.
export const schema = z.object({ messageId: z.number().int().positive() });
export type InputType = z.infer<typeof schema>;
export type OutputType = { message: ChatMessage };

export const postChatDelete = (body: InputType) => apiCall<OutputType>("POST", "chat/delete", schema.parse(body));
