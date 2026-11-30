import { z } from "zod";
import { apiCall } from "../../helpers/apiCall";

export const schema = z.object({
  lines: z.string().trim().min(1, "Paste at least one offer").max(100_000),
});

export type InputType = z.infer<typeof schema>;
export type OutputType = { created: number; errors: string[] };

export const postAdminTasks = (body: InputType) =>
  apiCall<OutputType>("POST", "admin/tasks", schema.parse(body));