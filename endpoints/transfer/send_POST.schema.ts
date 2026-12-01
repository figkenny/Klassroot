import { z } from "zod";
import { apiCall } from "../../helpers/apiCall";

export const schema = z.object({
  email: z.string().trim().email("Enter a valid email address").max(200),
  amountKobo: z.number().int().positive(),
  note: z.string().trim().max(120, "Keep the note under 120 characters").default(""),
});
export type InputType = z.input<typeof schema>;
export type OutputType = { balanceKobo: number; toName: string };

export const postTransferSend = (body: InputType) => apiCall<OutputType>("POST", "transfer/send", schema.parse(body));
