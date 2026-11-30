import { z } from "zod";
import { apiCall } from "../../helpers/apiCall";
import type { getCourseExtras } from "../../helpers/courseExtras";

export const schema = z.object({ courseId: z.coerce.number().int().positive() });
export type InputType = z.infer<typeof schema>;
export type OutputType = Awaited<ReturnType<typeof getCourseExtras>>;
export const getCourseExtrasApi = (courseId: number) => apiCall<OutputType>("GET", `course/extras?courseId=${courseId}`);