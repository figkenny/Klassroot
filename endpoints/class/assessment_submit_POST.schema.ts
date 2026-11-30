import { z } from "zod";
import { apiCall } from "../../helpers/apiCall";

// answers: question id -> the option the student chose (0 = first option)
export const schema = z.object({
  postId: z.number().int().positive(),
  answers: z.record(z.string(), z.number().int().min(0).max(9)),
});

export type InputType = z.infer<typeof schema>;
export type OutputType = { score: number; total: number; percent: number; late: boolean };

export const postAssessmentSubmit = (body: InputType) => apiCall<OutputType>("POST", "class/assessment_submit", schema.parse(body));
