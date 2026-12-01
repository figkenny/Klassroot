import { z } from "zod";
import { apiCall } from "../../helpers/apiCall";

// Anyone in a chat or group can report a message (for example adult content). Admins review reports and can remove the media.
export const schema = z.object({
  kind: z.enum(["message", "group_message"]),
  messageId: z.number().int().positive(),
  reason: z.string().trim().max(300).default(""),
});
export type InputType = z.input<typeof schema>;
export type OutputType = { ok: true };

export const postChatReport = (body: InputType) => apiCall<OutputType>("POST", "chat/report", schema.parse(body));
