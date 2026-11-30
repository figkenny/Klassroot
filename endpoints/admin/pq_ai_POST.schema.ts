import { z } from "zod";
import { apiCall } from "../../helpers/apiCall";
import { PQ_BODY_KEYS } from "../../helpers/pastQuestions";

export const schema = z.object({
  body: z.enum(PQ_BODY_KEYS),
  subject: z.string().trim().min(2).max(60),
  topic: z.string().trim().min(3, "Say which topic the questions should cover").max(200),
  count: z.number().int().min(1).max(15).default(10),
});

export type InputType = z.input<typeof schema>;
export type OutputType = { questions: { question: string; options: string[]; correctIndex: number; explanation?: string }[] };

export const postAdminPqAi = (body: InputType) => apiCall<OutputType>("POST", "admin/pq_ai", schema.parse(body));
