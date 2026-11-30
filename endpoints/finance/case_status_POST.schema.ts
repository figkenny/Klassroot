import { z } from "zod";
import { apiCall } from "../../helpers/apiCall";

export const schema = z.object({ caseId: z.number().int().positive(), status: z.enum(["open", "resolved"]) });

export type InputType = z.infer<typeof schema>;
export type OutputType = { ok: true };

export const postFinanceCaseStatus = (body: InputType) => apiCall<OutputType>("POST", "finance/case_status", schema.parse(body));
