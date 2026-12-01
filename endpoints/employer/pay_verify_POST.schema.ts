import { z } from "zod";
import { apiCall } from "../../helpers/apiCall";

export const schema = z.object({
  reference: z.string().trim().min(6).max(64),
});

export type InputType = z.infer<typeof schema>;
export type OutputType = { status: "confirmed" | "pending" | "unknown"; detail?: string };

export const postEmployerPayVerify = (body: InputType) =>
  apiCall<OutputType>("POST", "employer/pay_verify", schema.parse(body));