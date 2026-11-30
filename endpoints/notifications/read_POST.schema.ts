import { z } from "zod";
import { apiCall } from "../../helpers/apiCall";

export const schema = z.object({
  id: z.number().int().positive().optional(),
  all: z.boolean().optional(),
});

export type InputType = z.infer<typeof schema>;
export type OutputType = { ok: true };

export const postNotificationsRead = (body: InputType) =>
  apiCall<OutputType>("POST", "notifications/read", schema.parse(body));