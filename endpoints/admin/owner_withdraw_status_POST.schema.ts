import { z } from "zod";
import { apiCall } from "../../helpers/apiCall";

export const schema = z.object({ id: z.number().int().positive(), action: z.enum(["paid", "cancel"]) });
export type InputType = z.infer<typeof schema>;
export type OutputType = { ok: true };
export const postOwnerWithdrawStatus = (body: InputType) => apiCall<OutputType>("POST", "admin/owner_withdraw_status", schema.parse(body));
