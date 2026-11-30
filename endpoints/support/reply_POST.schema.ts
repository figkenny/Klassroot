import { z } from "zod";
import { apiCall } from "../../helpers/apiCall";

export const schema = z.object({
  ticketId: z.number().int().positive(),
  body: z.string().trim().min(1, "Write a message").max(1500, "That message is too long"),
});

export type InputType = z.infer<typeof schema>;
export type OutputType = { ok: true };

export const postTicketReply = (body: InputType) => apiCall<OutputType>("POST", "support/reply", schema.parse(body));