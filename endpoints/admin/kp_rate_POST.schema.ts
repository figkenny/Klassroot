import { z } from "zod";
import { apiCall } from "../../helpers/apiCall";

// Naira per US dollar, used only to show points in dollars.
export const schema = z.object({ ngnPerUsd: z.number().min(100, "That rate looks too low").max(100_000, "That rate looks too high") });
export type InputType = z.infer<typeof schema>;
export type OutputType = { ok: true };

export const postAdminKpRate = (body: InputType) => apiCall<OutputType>("POST", "admin/kp_rate", schema.parse(body));
