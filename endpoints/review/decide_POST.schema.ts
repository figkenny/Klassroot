import { z } from "zod";
import { apiCall } from "../../helpers/apiCall";

export const schema = z.object({
  submissionId: z.number().int().positive(),
  approve: z.boolean(),
});

export type InputType = z.infer<typeof schema>;
export type OutputType = { ok: true };

export const postReviewDecision = (body: InputType) =>
  apiCall<OutputType>("POST", "review/decide", schema.parse(body));