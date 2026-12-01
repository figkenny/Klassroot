import { z } from "zod";
import { apiCall } from "../../helpers/apiCall";

export const schema = z.object({ amountKobo: z.number().int().positive() });

export type InputType = z.infer<typeof schema>;
export type OutputType = { amountKobo: number; feeKobo: number; netKobo: number };

export const postVoucherCashout = (body: InputType) => apiCall<OutputType>("POST", "voucher/cashout", schema.parse(body));
