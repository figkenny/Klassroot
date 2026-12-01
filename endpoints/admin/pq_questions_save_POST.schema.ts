import { z } from "zod";
import { apiCall } from "../../helpers/apiCall";
import { PQ_BODY_KEYS } from "../../helpers/pastQuestions";

const question = z.object({
  question: z.string().trim().min(5).max(1500),
  options: z.array(z.string().trim().min(1).max(400)).min(2).max(5),
  correctIndex: z.number().int().min(0).max(4),
  explanation: z.string().trim().max(1500).default(""),
});

export const schema = z.object({
  // give an id to change one question; leave it out to add the questions below
  id: z.number().int().positive().optional(),
  body: z.enum(PQ_BODY_KEYS),
  subject: z.string().trim().min(2).max(60),
  year: z.number().int().min(1980).max(2100).nullable().default(null),
  topic: z.string().trim().max(120).default(""),
  school: z.string().trim().max(120).default(""),
  status: z.enum(["published", "draft"]).default("published"),
  questions: z.array(question).min(1).max(200),
});

export type InputType = z.input<typeof schema>;
export type OutputType = { saved: number };

export const postAdminPqQuestionsSave = (body: InputType) => apiCall<OutputType>("POST", "admin/pq_questions_save", schema.parse(body));
