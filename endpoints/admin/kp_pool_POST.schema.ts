import { z } from "zod";
import { apiCall } from "../../helpers/apiCall";

// The first season's daily pool (it halves every season). Lowering it is always allowed; the total supply cap still applies.
export const schema = z.object({ dailyPool: z.number().int().min(0).max(400_000, "The daily pool can't be above 400,000 KP") });
export type InputType = z.infer<typeof schema>;
export type OutputType = { ok: true };

export const postAdminKpPool = (body: InputType) => apiCall<OutputType>("POST", "admin/kp_pool", schema.parse(body));
