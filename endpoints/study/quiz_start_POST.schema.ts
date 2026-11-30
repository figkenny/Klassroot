import { z } from "zod";
import { apiCall } from "../../helpers/apiCall";
import type { startLessonQuiz } from "../../helpers/study";

export const schema = z.object({ courseId: z.number().int().positive(), lessonId: z.number().int().positive() });
export type InputType = z.infer<typeof schema>;
export type OutputType = Awaited<ReturnType<typeof startLessonQuiz>>;
export const postQuizStart = (body: InputType) => apiCall<OutputType>("POST", "study/quiz_start", schema.parse(body));