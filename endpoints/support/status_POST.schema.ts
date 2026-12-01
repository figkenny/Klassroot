import { z } from "zod";
import { apiCall } from "../../helpers/apiCall";

export const schema = z.object({
  ticketId: z.number().int().positive(),
  status: z.enum(["in_progress", "resolved"]),
});

export type InputType = z.infer<typeof schema>;
export type OutputType = { ok: true };

export const postTicketStatus = (body: InputType) => apiCall<OutputType>("POST", "support/status", schema.parse(body));