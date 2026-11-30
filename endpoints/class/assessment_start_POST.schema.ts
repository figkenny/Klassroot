import { z } from "zod";
import { apiCall } from "../../helpers/apiCall";

export const schema = z.object({ postId: z.number().int().positive() });

export type InputType = z.infer<typeof schema>;
export type OutputType = { ok: true };

export const postAssessmentStart = (body: InputType) => apiCall<OutputType>("POST", "class/assessment_start", schema.parse(body));
