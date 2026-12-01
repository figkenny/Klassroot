import { z } from "zod";
import { apiCall } from "../../helpers/apiCall";
import { MAX_PER_PURCHASE } from "../../helpers/giftVouchers";
import type { VoucherView } from "../../helpers/voucherTypes";

export const schema = z.object({
  amountKobo: z.number().int().positive(),
  quantity: z.number().int().min(1).max(MAX_PER_PURCHASE).default(1),
  message: z.string().trim().max(200, "Keep the message under 200 characters").default(""),
  recipientName: z.string().trim().max(60).default(""),
});

export type InputType = z.input<typeof schema>;
export type OutputType = { vouchers: VoucherView[]; balanceKobo: number };

export const postVoucherBuy = (body: InputType) => apiCall<OutputType>("POST", "voucher/buy", schema.parse(body));
