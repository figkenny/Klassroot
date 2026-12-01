import { z } from "zod";
import { apiCall } from "../../helpers/apiCall";

export const schema = z.object({
  submissionId: z.number().int().positive(),
  rating: z.number().int().min(1, "Choose a star rating").max(5),
  comment: z.string().trim().max(300).default(""),
});

export type InputType = z.input<typeof schema>;
export type OutputType = { ok: true };

export const postReviewRate = (body: InputType) =>
  apiCall<OutputType>("POST", "review/rate", schema.parse(body));