import { z } from "zod";
import { apiCall } from "../../helpers/apiCall";
import type { CourseDetail } from "../../helpers/courseTypes";

export const schema = z.object({ id: z.coerce.number().int().positive() });

export type InputType = z.infer<typeof schema>;
export type OutputType = CourseDetail;

export const getCourse = (id: number) => apiCall<OutputType>("GET", `course/get?id=${id}`);