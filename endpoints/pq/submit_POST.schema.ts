import { z } from "zod";
import { apiCall } from "../../helpers/apiCall";

export const schema = z.object({
  id: z.number().int().positive(),
  answers: z.array(z.number().int().min(0).max(4).nullable()).max(200),
});

export type InputType = z.infer<typeof schema>;
export type OutputType = { ok: true };

export const postPqSubmit = (body: InputType) => apiCall<OutputType>("POST", "pq/submit", schema.parse(body));
