import { z } from "zod";
import { apiCall } from "../../helpers/apiCall";

// approve = true means "I have paid this out"; false rejects and refunds the worker's balance.
export const schema = z.object({
  id: z.number().int().positive(),
  approve: z.boolean(),
});

export type InputType = z.infer<typeof schema>;
export type OutputType = { ok: true };

export const postAdminWithdrawal = (body: InputType) =>
  apiCall<OutputType>("POST", "admin/withdrawal", schema.parse(body));