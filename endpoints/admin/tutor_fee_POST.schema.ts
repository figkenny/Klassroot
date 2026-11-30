import { z } from "zod";
import { apiCall } from "../../helpers/apiCall";

// feeKobo = the platform fee this tutor must pay (0 waives it); null puts back the standard fee
export const schema = z.object({
  id: z.number().int().positive(),
  feeKobo: z.number().int().min(0, "The fee cannot be negative").max(500_000, "The fee cannot be more than the standard ₦5,000").nullable(),
});

export type InputType = z.infer<typeof schema>;
export type OutputType = { ok: true };

export const postTutorFee = (body: InputType) => apiCall<OutputType>("POST", "admin/tutor_fee", schema.parse(body));
