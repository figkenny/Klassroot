import { z } from "zod";
import { apiCall } from "../../helpers/apiCall";

export const schema = z.object({ attemptId: z.number().int().positive() });

export type InputType = z.infer<typeof schema>;
export type OutputType = { ok: true };

export const postAssessmentReset = (body: InputType) => apiCall<OutputType>("POST", "class/assessment_reset", schema.parse(body));
