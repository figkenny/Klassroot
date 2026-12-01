import { z } from "zod";
import { apiCall } from "../../helpers/apiCall";

const question = z
  .object({
    id: z.number().int().positive().optional(),
    question: z.string().trim().min(5, "Each quiz question needs some text").max(400),
    options: z.array(z.string().trim().min(1, "Options can't be empty").max(200)).min(2).max(5),
    correctIndex: z.number().int().min(0),
    explanation: z.string().trim().min(3, "Add a short explanation for each question").max(500),
  })
  .refine((q) => q.correctIndex < q.options.length, { message: "Mark one option as correct", path: ["correctIndex"] });

export const schema = z.object({
  courseId: z.number().int().positive(),
  estimatedMinutes: z.number().int().min(1).max(100000).nullable(),
  requirements: z.string().trim().max(1000).default(""),
  outcomes: z
    .array(
      z.object({
        id: z.number().int().positive().optional(),
        text: z.string().trim().min(3, "Each learning outcome needs some text").max(200),
        lessonIds: z.array(z.number().int().positive()).max(60),
      })
    )
    .max(12, "Up to 12 learning outcomes"),
  quizzes: z
    .array(z.object({ lessonId: z.number().int().positive(), questions: z.array(question).max(20, "Up to 20 questions per lesson quiz") }))
    .max(60),
});
export type InputType = z.input<typeof schema>;
export type OutputType = { ok: true };
export const postCourseExtras = (body: InputType) => apiCall<OutputType>("POST", "course/extras", schema.parse(body));