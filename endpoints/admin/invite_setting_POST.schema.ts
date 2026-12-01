import { z } from "zod";
import { apiCall } from "../../helpers/apiCall";

export const schema = z.object({ percent: z.number().min(0, "Enter 0 or more").max(20, "The most you can set is 20%") });
export type InputType = z.infer<typeof schema>;
export type OutputType = { ok: true };
export const postInviteSetting = (body: InputType) => apiCall<OutputType>("POST", "admin/invite_setting", schema.parse(body));