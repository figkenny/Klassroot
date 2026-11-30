import { z } from "zod";
import { apiCall } from "../../helpers/apiCall";

export const schema = z.object({ competitionId: z.number().int().positive() });
export type InputType = z.infer<typeof schema>;
export type OutputType = { ok: true };
export const postQuizJoin = (body: InputType) => apiCall<OutputType>("POST", "quiz/join", schema.parse(body));