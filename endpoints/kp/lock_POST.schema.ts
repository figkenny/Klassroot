import { z } from "zod";
import { apiCall } from "../../helpers/apiCall";
import { KP_LOCK_PERIODS, KP_MIN_LOCK } from "../../helpers/kpRules";

export const schema = z.object({
  amount: z.number().int().min(KP_MIN_LOCK, `The smallest lock is ${KP_MIN_LOCK.toLocaleString()} KP`),
  days: z.number().int().refine((d) => KP_LOCK_PERIODS.some((p) => p.days === d), "Choose 1, 7, 30 or 90 days"),
});
export type InputType = z.infer<typeof schema>;
export type OutputType = { ok: true };

export const postKpLock = (body: InputType) => apiCall<OutputType>("POST", "kp/lock", schema.parse(body));
