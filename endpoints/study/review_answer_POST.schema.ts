import { z } from "zod";
import { apiCall } from "../../helpers/apiCall";
import type { answerReview } from "../../helpers/study";

export const schema = z.object({ cardId: z.number().int().positive(), choice: z.number().int().min(0).max(4) });
export type InputType = z.infer<typeof schema>;
export type OutputType = Awaited<ReturnType<typeof answerReview>>;
export const postReviewAnswer = (body: InputType) => apiCall<OutputType>("POST", "study/review_answer", schema.parse(body));