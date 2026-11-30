import { z } from "zod";
import { apiCall } from "../../helpers/apiCall";
import { ALIAS_BLOCKED } from "../../helpers/aliasRules";

// alias = null removes the private identity
export const schema = z.object({
  email: z.string().trim().toLowerCase().email("Enter the member's email address"),
  alias: z
    .string()
    .trim()
    .min(2, "The public name is too short")
    .max(40, "The public name is too long")
    .regex(/^[\p{L}\p{N} .'-]+$/u, "Use letters, numbers, spaces, dots, apostrophes and hyphens only")
    .refine((v) => !ALIAS_BLOCKED.test(v), "That name sounds official. Choose an ordinary name.")
    .nullable(),
});

export type InputType = z.infer<typeof schema>;
export type OutputType = { ok: true; name: string };

export const postAlias = (body: InputType) => apiCall<OutputType>("POST", "admin/alias", schema.parse(body));
