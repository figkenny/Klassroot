import { z } from "zod";
import { apiCall } from "../../helpers/apiCall";

export const schema = z.object({
  classId: z.number().int().positive(),
  topic: z.string().trim().min(3, "Say what the questions should be about").max(300),
  level: z.enum(["beginner", "intermediate", "advanced"]).default("intermediate"),
  count: z.number().int().min(1).max(20).default(5),
  // optional: lesson text the questions must come from
  material: z.string().trim().max(6000).default(""),
});

export type InputType = z.input<typeof schema>;
export type OutputType = { questions: { question: string; options: string[]; correctIndex: number; explanation?: string }[] };

export const postAiClassQuestions = (body: InputType) => apiCall<OutputType>("POST", "ai/class_questions", schema.parse(body));
