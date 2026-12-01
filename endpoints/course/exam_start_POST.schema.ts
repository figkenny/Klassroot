import { z } from "zod";
import { apiCall } from "../../helpers/apiCall";

export const schema = z.object({ courseId: z.number().int().positive() });

export type InputType = z.infer<typeof schema>;
export type ExamQuestion = { id: number; question: string; options: string[] };
export type OutputType = { attemptId: number; endsAt: string; minutes: number; questions: ExamQuestion[] };

export const postExamStart = (body: InputType) => apiCall<OutputType>("POST", "course/exam_start", schema.parse(body));