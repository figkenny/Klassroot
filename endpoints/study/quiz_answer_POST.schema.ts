import { z } from "zod";
import { apiCall } from "../../helpers/apiCall";
import type { answerLessonQuiz } from "../../helpers/study";

export const schema = z.object({ attemptId: z.number().int().positive(), questionId: z.number().int().positive(), choice: z.number().int().min(0).max(4) });
export type InputType = z.infer<typeof schema>;
export type OutputType = Awaited<ReturnType<typeof answerLessonQuiz>>;
export const postQuizAnswer = (body: InputType) => apiCall<OutputType>("POST", "study/quiz_answer", schema.parse(body));