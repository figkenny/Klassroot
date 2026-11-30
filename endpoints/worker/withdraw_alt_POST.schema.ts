import { z } from "zod";
import { apiCall } from "../../helpers/apiCall";
import { platformRules } from "../../helpers/platformRules";

export const schema = z.object({
  method: z.enum(["paypal", "usdt"]),
  amountKobo: z.number().int().min(platformRules.minWithdrawKobo, "Minimum withdrawal is ₦1,000"),
  destination: z.string().trim().min(5).max(120),
  network: z.enum(["TRC20", "BEP20"]).optional(),
});

export type InputType = z.infer<typeof schema>;
export type OutputType = { payoutUsd: number };

export const postWithdrawAlt = (body: InputType) => apiCall<OutputType>("POST", "worker/withdraw_alt", schema.parse(body));