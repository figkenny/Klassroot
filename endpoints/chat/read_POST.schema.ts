import { z } from "zod";
import { apiCall } from "../../helpers/apiCall";

export const schema = z.object({
  withUserId: z.number().int().positive(),
});

export type InputType = z.infer<typeof schema>;
export type OutputType = { ok: true };

export const postChatRead = (body: InputType) =>
  apiCall<OutputType>("POST", "chat/read", schema.parse(body));