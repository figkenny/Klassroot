import { z } from "zod";
import { apiCall } from "../../helpers/apiCall";

export const schema = z.object({
  text: z.string().trim().min(1, "Paste at least one email").max(200_000),
});

export type InputType = z.infer<typeof schema>;
export type OutputType = { created: number; skipped: number; invalid: number };

export const postAdminImport = (body: InputType) =>
  apiCall<OutputType>("POST", "admin/import", schema.parse(body));