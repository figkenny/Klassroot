import { z } from "zod";
import { apiCall } from "../../helpers/apiCall";
import { MAX_BID_HOURS } from "../../helpers/jobRules";

export const schema = z.object({
  jobId: z.number().int().positive(),
  hours: z.number().int().min(1, "Say how many hours you need").max(MAX_BID_HOURS, "The timeframe is too long (30 days at most)"),
  message: z.string().trim().max(600, "Your message is too long").optional(),
});

export type InputType = z.infer<typeof schema>;
export type OutputType = { ok: true };

export const postJobBid = (body: InputType) => apiCall<OutputType>("POST", "jobs/bid", schema.parse(body));
