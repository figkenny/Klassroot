import { z } from "zod";
import { apiCall } from "../../helpers/apiCall";

// remove: delete the reported message for everyone and close every report about it. dismiss: close the report and leave the message.
export const schema = z.object({ reportId: z.number().int().positive(), action: z.enum(["remove", "dismiss"]) });
export type InputType = z.infer<typeof schema>;
export type OutputType = { ok: true };

export const postAdminChatReport = (body: InputType) => apiCall<OutputType>("POST", "admin/chat_report", schema.parse(body));
