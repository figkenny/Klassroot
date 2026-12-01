import { z } from "zod";
import { apiCall } from "../../helpers/apiCall";

export const schema = z.object({ ticketId: z.number().int().positive() });

export type InputType = z.infer<typeof schema>;
export type OutputType = { ok: true };

export const postTicketClaim = (body: InputType) => apiCall<OutputType>("POST", "support/claim", schema.parse(body));