import { z } from "zod";
import { apiCall } from "../../helpers/apiCall";
import { MAX_SPONSOR_FUND_NAIRA, MIN_SPONSOR_FUND_NAIRA } from "../../helpers/quizRules";

export const schema = z.object({
  sponsorName: z.string().trim().min(2, "Enter the sponsor name").max(80),
  title: z.string().trim().min(3, "Enter the quiz topic").max(120),
  description: z.string().trim().max(500).default(""),
  amountNaira: z.number().int().min(MIN_SPONSOR_FUND_NAIRA).max(MAX_SPONSOR_FUND_NAIRA),
  logoKey: z.string().max(200).optional(), // from sponsor/logo_upload
});
export type InputType = z.input<typeof schema>;
export type OutputType = { ok: true; message: string };
export const postSponsorRequest = (body: InputType) => apiCall<OutputType>("POST", "sponsor/request", schema.parse(body));
