import { z } from "zod";
import { apiCall } from "../../helpers/apiCall";

export const schema = z.object({ months: z.number().int().min(1).max(12) });

export type InputType = z.infer<typeof schema>;
export type OutputType = { expiresAt: string; balanceKobo: number };

export const postPqSubscribe = (body: InputType) => apiCall<OutputType>("POST", "pq/subscribe", schema.parse(body));
