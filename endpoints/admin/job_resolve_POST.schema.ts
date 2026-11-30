import { z } from "zod";
import { apiCall } from "../../helpers/apiCall";

export const schema = z.object({
  jobId: z.number().int().positive(),
  decision: z.enum(["release", "refund"]),
  note: z.string().trim().min(5, "Write a short reason for your decision").max(500),
});

export type InputType = z.infer<typeof schema>;
export type OutputType = { ok: true };

export const postJobResolve = (body: InputType) => apiCall<OutputType>("POST", "admin/job_resolve", schema.parse(body));
