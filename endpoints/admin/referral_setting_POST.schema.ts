import { z } from "zod";
import { apiCall } from "../../helpers/apiCall";

export const schema = z.object({
  rewardKobo: z.number().int().min(0).max(100000, "Maximum reward is ₦1,000"),
});

export type InputType = z.infer<typeof schema>;
export type OutputType = { ok: true };

export const postReferralSetting = (body: InputType) =>
  apiCall<OutputType>("POST", "admin/referral_setting", schema.parse(body));