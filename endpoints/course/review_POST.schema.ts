import { z } from "zod";
import { apiCall } from "../../helpers/apiCall";

export const schema = z.object({
  courseId: z.number().int().positive(),
  rating: z.number().int().min(1, "Choose a rating").max(5),
  comment: z.string().trim().max(1000, "Keep your review under 1,000 characters").default(""),
});
export type InputType = z.input<typeof schema>;
export type OutputType = { ok: true };
export const postCourseReview = (body: InputType) => apiCall<OutputType>("POST", "course/review", schema.parse(body));