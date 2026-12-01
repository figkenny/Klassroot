import { z } from "zod";
import { apiCall } from "../../helpers/apiCall";
import type { dueReviews } from "../../helpers/study";

export const schema = z.object({ courseId: z.coerce.number().int().positive().optional() });
export type InputType = z.infer<typeof schema>;
export type OutputType = Awaited<ReturnType<typeof dueReviews>>;
export const getDueReviews = (courseId?: number) => apiCall<OutputType>("GET", courseId ? `study/review?courseId=${courseId}` : "study/review");