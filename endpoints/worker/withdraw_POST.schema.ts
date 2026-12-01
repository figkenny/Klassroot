import { z } from "zod";
import { apiCall } from "../../helpers/apiCall";
import { platformRules } from "../../helpers/platformRules";

export const schema = z.object({
  amountKobo: z.number().int().min(platformRules.minWithdrawKobo, "Minimum withdrawal is ₦1,000"),
  bankCode: z.string().trim().max(10).optional(),
  bankName: z.string().trim().min(2, "Bank name is required").max(80),
  accountNumber: z.string().trim().regex(/^\d{10}$/, "Account number must be 10 digits"),
  accountName: z.string().trim().max(120).optional(),
});

export type InputType = z.infer<typeof schema>;
export type OutputType = { ok: true };

export const postWorkerWithdraw = (body: InputType) =>
  apiCall<OutputType>("POST", "worker/withdraw", schema.parse(body));