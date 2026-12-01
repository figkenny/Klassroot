import { z } from "zod";
import { apiCall } from "../../helpers/apiCall";

// approve = true: "I have paid these"; false: reject them and return the money to the members' balances.
export const schema = z.object({
  ids: z.array(z.number().int().positive()).min(1, "Select at least one withdrawal").max(500, "Select at most 500 at a time"),
  approve: z.boolean(),
});

export type InputType = z.infer<typeof schema>;
export type OutputType = { done: number; skipped: number };

export const postFinancePay = (body: InputType) => apiCall<OutputType>("POST", "finance/pay", schema.parse(body));
