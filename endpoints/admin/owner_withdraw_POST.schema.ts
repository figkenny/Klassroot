import { z } from "zod";
import { apiCall } from "../../helpers/apiCall";

export const OWNER_MIN_WITHDRAW_KOBO = 10_000; // ₦100

export const schema = z.object({
  amountKobo: z.number().int().min(OWNER_MIN_WITHDRAW_KOBO, "The smallest withdrawal is ₦100"),
  bankName: z.string().trim().min(2, "Enter the bank name").max(80),
  accountNumber: z.string().regex(/^\d{10}$/, "Enter the 10-digit account number"),
  accountName: z.string().trim().min(2, "Enter the account name").max(120),
});
export type InputType = z.infer<typeof schema>;
export type OutputType = { id: number };
export const postOwnerWithdraw = (body: InputType) => apiCall<OutputType>("POST", "admin/owner_withdraw", schema.parse(body));
