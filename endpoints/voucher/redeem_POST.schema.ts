import { z } from "zod";
import { apiCall } from "../../helpers/apiCall";

export const schema = z.object({ code: z.string().trim().min(8, "Type the voucher code").max(40) });

export type InputType = z.infer<typeof schema>;
export type OutputType = { amountKobo: number; balanceKobo: number; fromName: string };

export const postVoucherRedeem = (body: InputType) => apiCall<OutputType>("POST", "voucher/redeem", schema.parse(body));
