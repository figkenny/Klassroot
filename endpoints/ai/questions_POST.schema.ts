import { z } from "zod";
import { apiCall } from "../../helpers/apiCall";

export const schema = z.object({
  material: z.string().trim().min(30, "Paste the lesson text the exam should cover (at least 30 characters)").max(12000),
  count: z.number().int().min(3).max(20).default(8),
  difficulty: z.enum(["easy", "medium", "hard"]).default("medium"),
  // questions already drafted, so a long run of batches doesn't repeat itself
  avoid: z.array(z.string().trim().max(200)).max(80).default([]),
});

export type InputType = z.input<typeof schema>;
export type OutputType = { questions: { question: string; options: string[]; correctIndex: number }[] };

export const postAiQuestions = (body: InputType) => apiCall<OutputType>("POST", "ai/questions", schema.parse(body));