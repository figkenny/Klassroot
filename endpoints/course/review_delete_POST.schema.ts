import { z } from "zod";
import { apiCall } from "../../helpers/apiCall";

export const schema = z.object({ courseId: z.number().int().positive() });
export type InputType = z.infer<typeof schema>;
export type OutputType = { ok: true };
export const postCourseReviewDelete = (body: InputType) => apiCall<OutputType>("POST", "course/review_delete", schema.parse(body));