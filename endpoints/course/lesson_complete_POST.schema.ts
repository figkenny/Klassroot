import { z } from "zod";
import { apiCall } from "../../helpers/apiCall";

export const schema = z.object({ courseId: z.number().int().positive(), lessonId: z.number().int().positive() });

export type InputType = z.infer<typeof schema>;
export type OutputType = { ok: true };

export const postLessonComplete = (body: InputType) => apiCall<OutputType>("POST", "course/lesson_complete", schema.parse(body));