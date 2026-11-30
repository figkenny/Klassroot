import { z } from "zod";
import { apiCall } from "../../helpers/apiCall";

export const schema = z.object({
  topic: z.string().trim().min(3, "Tell the AI what the questions should be about").max(400),
  stage: z.enum(["state_round", "quarter_final", "semi_final", "final"]),
  count: z.number().int().min(3).max(25).default(10),
  // questions already drafted, so a long run of batches doesn't repeat itself
  avoid: z.array(z.string().trim().max(200)).max(80).default([]),
});
export type InputType = z.input<typeof schema>;
export type OutputType = { lines: string; count: number };
export const postAdminQuizAi = (body: InputType) => apiCall<OutputType>("POST", "admin/quiz_ai", schema.parse(body));