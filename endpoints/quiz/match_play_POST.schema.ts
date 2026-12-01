import { z } from "zod";
import { apiCall } from "../../helpers/apiCall";

export const schema = z.discriminatedUnion("action", [
  z.object({ action: z.literal("start"), competitionId: z.number().int().positive() }),
  z.object({
    action: z.literal("submit"),
    competitionId: z.number().int().positive(),
    answers: z.array(z.object({ questionId: z.number().int(), choice: z.number().int() })).max(200),
  }),
]);
export type InputType = z.input<typeof schema>;
export type OutputType = {
  questions?: { id: number; question: string; options: string[] }[];
  secondsLeft?: number;
  score?: number;
  total?: number;
  roundLabel?: string;
};
export const postQuizMatchPlay = (body: InputType) => apiCall<OutputType>("POST", "quiz/match_play", schema.parse(body));