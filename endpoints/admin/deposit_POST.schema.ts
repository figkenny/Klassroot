import { z } from "zod";
import { apiCall } from "../../helpers/apiCall";

export const schema = z.object({
  id: z.number().int().positive(),
  approve: z.boolean(),
});

export type InputType = z.infer<typeof schema>;
export type OutputType = { ok: true };

export const postAdminDeposit = (body: InputType) =>
  apiCall<OutputType>("POST", "admin/deposit", schema.parse(body));