import { z } from "zod";
import { apiCall } from "../../helpers/apiCall";

export const schema = z.object({
  amountKobo: z.number().int().min(50000, "Minimum deposit is ₦500").max(500_000_000),
});

export type InputType = z.infer<typeof schema>;
export type OutputType = { link: string; reference: string };

export const postEmployerPay = (body: InputType) =>
  apiCall<OutputType>("POST", "employer/pay", schema.parse(body));