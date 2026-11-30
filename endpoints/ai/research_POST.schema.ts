import { z } from "zod";
import { apiCall } from "../../helpers/apiCall";

export const schema = z.object({
  query: z.string().trim().min(5, "Ask a fuller question").max(300),
});

export type InputType = z.infer<typeof schema>;
export type OutputType = { answer: string; sources: string[] };

export const postAiResearch = (body: InputType) => apiCall<OutputType>("POST", "ai/research", schema.parse(body));