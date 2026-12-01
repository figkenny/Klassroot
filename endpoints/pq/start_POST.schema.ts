import { z } from "zod";
import { apiCall } from "../../helpers/apiCall";
import { PQ_BODY_KEYS, PRACTICE_COUNTS } from "../../helpers/pastQuestions";

export const schema = z.object({
  body: z.enum(PQ_BODY_KEYS),
  mode: z.enum(["practice", "mock"]),
  subjects: z.array(z.string().trim().min(2).max(60)).min(1).max(4),
  // optional: only questions from this exam year
  year: z.number().int().min(1980).max(2100).optional(),
  // practice only: how many questions
  count: z.number().int().refine((n) => (PRACTICE_COUNTS as readonly number[]).includes(n), "Choose 10, 20 or 40 questions").default(20),
  // practice only: set a timer (mocks are always timed)
  timed: z.boolean().default(false),
});

export type InputType = z.input<typeof schema>;
export type OutputType = { attemptId: number };

export const postPqStart = (body: InputType) => apiCall<OutputType>("POST", "pq/start", schema.parse(body));
