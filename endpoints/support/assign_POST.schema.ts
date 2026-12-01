import { z } from "zod";
import { apiCall } from "../../helpers/apiCall";

export const schema = z.object({
  ticketId: z.number().int().positive(),
  agentId: z.number().int().positive().nullable(),
});

export type InputType = z.infer<typeof schema>;
export type OutputType = { ok: true };

export const postTicketAssign = (body: InputType) => apiCall<OutputType>("POST", "support/assign", schema.parse(body));