import { z } from "zod";
import { apiCall } from "../../helpers/apiCall";

export const schema = z.object({ email: z.string().trim().email("Enter a valid email address").max(200) });
export type InputType = z.input<typeof schema>;
export type OutputType = { name: string };

export const getTransferLookup = (p: InputType) => apiCall<OutputType>("GET", `transfer/lookup?email=${encodeURIComponent(p.email)}`);
