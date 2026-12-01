import { z } from "zod";
import { apiCall } from "../../helpers/apiCall";

export const schema = z.object({
  mode: z.enum(["outline", "lesson"]),
  topic: z.string().trim().min(3, "Enter a topic").max(200),
  level: z.enum(["beginner", "intermediate", "advanced"]).default("beginner"),
  length: z.enum(["short", "medium", "long"]).default("medium"),
  lessonCount: z.number().int().min(3).max(12).default(6),
  notes: z.string().trim().max(1000).default(""),
  useWebSearch: z.boolean().default(false),
});

export type InputType = z.input<typeof schema>;
export type OutputType =
  | { mode: "outline"; lessons: { title: string; summary: string }[]; sources: string[] }
  | { mode: "lesson"; title: string; content: string; sources: string[] };

export const postAiLesson = (body: InputType) => apiCall<OutputType>("POST", "ai/lesson", schema.parse(body));