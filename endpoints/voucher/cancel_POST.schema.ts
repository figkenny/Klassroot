import { z } from "zod";
import { apiCall } from "../../helpers/apiCall";

export const schema = z.object({ id: z.number().int().positive() });

export type InputType = z.infer<typeof schema>;
export type OutputType = { refundedKobo: number };

export const postVoucherCancel = (body: InputType) => apiCall<OutputType>("POST", "voucher/cancel", schema.parse(body));
