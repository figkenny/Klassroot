import { z } from "zod";
import { apiCall } from "../../helpers/apiCall";

export const schema = z.object({ userId: z.number().int().positive() });

export type InputType = z.infer<typeof schema>;
export type OutputType = { ok: true };

export const postFinanceRemove = (body: InputType) => apiCall<OutputType>("POST", "admin/finance_remove", schema.parse(body));
