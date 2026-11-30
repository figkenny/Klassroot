import { z } from "zod";
import { apiCall } from "../../helpers/apiCall";
import type { courseProgress } from "../../helpers/study";

export const schema = z.object({ courseId: z.coerce.number().int().positive() });
export type InputType = z.infer<typeof schema>;
export type OutputType = Awaited<ReturnType<typeof courseProgress>>;
export const getCourseProgress = (courseId: number) => apiCall<OutputType>("GET", `study/progress?courseId=${courseId}`);