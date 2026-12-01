import { z } from "zod";
import { apiCall } from "../../helpers/apiCall";
import { CHAT_REACTIONS } from "../../helpers/chatTypes";
import type { GroupMessage } from "../../helpers/groupTypes";

// Any member can react. The same reaction again removes it; a different one replaces it.
export const schema = z.object({ messageId: z.number().int().positive(), emoji: z.enum(CHAT_REACTIONS) });
export type InputType = z.infer<typeof schema>;
export type OutputType = { message: GroupMessage };

export const postGroupReact = (body: InputType) => apiCall<OutputType>("POST", "group/react", schema.parse(body));
