import { z } from "zod";
import { apiCall } from "../../helpers/apiCall";

export const schema = z.object({
  attemptId: z.number().int().positive(),
  answers: z.array(z.object({ questionId: z.number().int().positive(), choice: z.number().int().min(0).max(4) })).max(100),
});

export type InputType = z.infer<typeof schema>;
export type OutputType = {
  scorePercent: number;
  passed: boolean;
  passMark: number;
  timedOut: boolean;
  certificateCode: string | null;
  attemptsLeft: number;
};

export const postExamSubmit = (body: InputType) => apiCall<OutputType>("POST", "course/exam_submit", schema.parse(body));