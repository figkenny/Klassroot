import { z } from "zod";
import { apiCall } from "../../helpers/apiCall";

export const schema = z.object({
  bankCode: z.string().trim().min(2).max(10),
  accountNumber: z.string().trim().regex(/^\d{10}$/, "Account number must be 10 digits"),
});

export type InputType = z.infer<typeof schema>;
export type OutputType = { accountName: string };

export const postBankResolve = (body: InputType) =>
  apiCall<OutputType>("POST", "bank/resolve", schema.parse(body));