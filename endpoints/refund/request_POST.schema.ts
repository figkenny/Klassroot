import { z } from "zod";
import { apiCall } from "../../helpers/apiCall";

export const schema = z.object({
  kind: z.enum(["class", "course"]),
  targetId: z.number().int().positive(),
  reason: z.string().trim().min(10, "Tell us why (at least 10 characters)").max(500),
});

export type InputType = z.infer<typeof schema>;
export type OutputType = { ok: true };

export const postRefundRequest = (body: InputType) => apiCall<OutputType>("POST", "refund/request", schema.parse(body));