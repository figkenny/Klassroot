import { z } from "zod";
import { apiCall } from "../../helpers/apiCall";

export const schema = z.object({ id: z.number().int().positive() });

export type InputType = z.infer<typeof schema>;
export type OutputType = { ok: true; refundedKobo: number };

export const postAdminVoucherCancel = (body: InputType) => apiCall<OutputType>("POST", "admin/voucher_cancel", schema.parse(body));
