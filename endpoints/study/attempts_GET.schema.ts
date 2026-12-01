import { z } from "zod";
import { apiCall } from "../../helpers/apiCall";
import type { listLessonAttempts } from "../../helpers/study";

export const schema = z.object({ courseId: z.coerce.number().int().positive(), lessonId: z.coerce.number().int().positive() });
export type InputType = z.infer<typeof schema>;
export type OutputType = { attempts: Awaited<ReturnType<typeof listLessonAttempts>> };
export const getQuizAttempts = (courseId: number, lessonId: number) => apiCall<OutputType>("GET", `study/attempts?courseId=${courseId}&lessonId=${lessonId}`);