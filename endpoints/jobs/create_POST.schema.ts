import { z } from "zod";
import { apiCall } from "../../helpers/apiCall";
import { JOB_CATEGORIES, MAX_JOB_KOBO, MIN_JOB_KOBO } from "../../helpers/jobRules";

export const schema = z.object({
  title: z.string().trim().min(5, "Give the job a clear title (at least 5 letters)").max(100, "The title is too long"),
  description: z.string().trim().min(30, "Describe the job in detail (at least 30 characters)").max(4000, "The description is too long"),
  category: z.enum(JOB_CATEGORIES),
  priceKobo: z.number().int().min(MIN_JOB_KOBO, "The minimum price is ₦500").max(MAX_JOB_KOBO, "The maximum price is ₦500,000"),
  // when the poster needs it by (optional)
  neededInDays: z.number().int().min(1).max(60).optional(),
});

export type InputType = z.infer<typeof schema>;
export type OutputType = { id: number };

export const postJobCreate = (body: InputType) => apiCall<OutputType>("POST", "jobs/create", schema.parse(body));
