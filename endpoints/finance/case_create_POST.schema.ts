import { z } from "zod";
import { apiCall } from "../../helpers/apiCall";

// A customer service representative passes a member's payment complaint to Finance.
export const schema = z.object({
  subject: z.string().trim().min(3, "Give the complaint a short title").max(120, "That title is too long"),
  body: z.string().trim().min(5, "Describe the payment problem").max(1500, "That message is too long"),
  memberEmail: z.string().trim().toLowerCase().email("Enter the member's email address").optional().or(z.literal("").transform(() => undefined)),
  withdrawalId: z.number().int().positive().optional(),
});

export type InputType = z.infer<typeof schema>;
export type OutputType = { id: number };

export const postFinanceCaseCreate = (body: InputType) => apiCall<OutputType>("POST", "finance/case_create", schema.parse(body));
