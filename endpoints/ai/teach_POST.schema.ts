import { z } from "zod";
import { apiCall } from "../../helpers/apiCall";
import type { Diagram } from "../../helpers/aiParse";

export const schema = z.object({
  topic: z.string().trim().min(3, "Enter a topic").max(200),
  subject: z.enum(["maths", "chemistry", "science", "other", "drawing"]).default("maths"),
  level: z.enum(["beginner", "intermediate", "advanced"]).default("intermediate"),
  withDiagram: z.boolean().default(true),
  notes: z.string().trim().max(600).default(""),
});

export type InputType = z.input<typeof schema>;
export type OutputType = {
  title: string;
  // plain text: explanation, worked examples and a short recap
  explanation: string;
  diagram: Diagram | null;
};

export const postAiTeach = (body: InputType) => apiCall<OutputType>("POST", "ai/teach", schema.parse(body));
