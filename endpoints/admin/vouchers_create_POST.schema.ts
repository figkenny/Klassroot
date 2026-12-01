import { z } from "zod";
import { apiCall } from "../../helpers/apiCall";
import { MAX_ADMIN_BATCH } from "../../helpers/giftVouchers";

export const schema = z.object({
  count: z.number().int().min(1).max(MAX_ADMIN_BATCH),
  amountKobo: z.number().int().positive(),
  // for your own records, e.g. "Greenfield School, Nov 2026"
  label: z.string().trim().min(2, "Name this batch").max(80),
  validMonths: z.number().int().min(1).max(24).default(12),
  message: z.string().trim().max(200).default(""),
});

export type InputType = z.input<typeof schema>;
export type OutputType = { label: string; amountKobo: number; codes: string[] };

export const postAdminVouchersCreate = (body: InputType) => apiCall<OutputType>("POST", "admin/vouchers_create", schema.parse(body));
