import { z } from "zod";
import { apiCall } from "../../helpers/apiCall";

export const CLASSWORK_KINDS = ["notes", "classwork", "test", "homework", "other"] as const;
export type ClassworkKind = (typeof CLASSWORK_KINDS)[number];

export const schema = z.object({
  classId: z.number().int().positive(),
  kind: z.enum(CLASSWORK_KINDS).default("notes"),
  topic: z.string().trim().min(3, "Say what it should be about").max(300),
  level: z.enum(["beginner", "intermediate", "advanced"]).default("intermediate"),
  count: z.number().int().min(1).max(20).default(5), // number of questions, for classwork, tests and homework
  withAnswers: z.boolean().default(false), // include a marking guide (shown to the tutor; you decide what to post)
  extra: z.string().trim().max(600).default(""),
});

export type InputType = z.input<typeof schema>;
export type OutputType = { title: string; text: string };

export const postAiClasswork = (body: InputType) => apiCall<OutputType>("POST", "ai/classwork", schema.parse(body));
