import { z } from "zod";
import { apiCall } from "../../helpers/apiCall";
import type { listCourseReviews } from "../../helpers/study";

export const schema = z.object({ courseId: z.coerce.number().int().positive() });
export type InputType = z.infer<typeof schema>;
export type OutputType = Awaited<ReturnType<typeof listCourseReviews>> & { canReview: boolean; hasMine: boolean };
export const getCourseReviews = (courseId: number) => apiCall<OutputType>("GET", `course/reviews?courseId=${courseId}`);