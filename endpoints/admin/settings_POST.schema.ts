import { z } from "zod";
import { apiCall } from "../../helpers/apiCall";

export const schema = z.object({
  paymentInstructions: z.string().trim().min(3, "Enter your payment instructions").max(2000),
});

export type InputType = z.infer<typeof schema>;
export type OutputType = { ok: true };

export const postAdminSettings = (body: InputType) =>
  apiCall<OutputType>("POST", "admin/settings", schema.parse(body));