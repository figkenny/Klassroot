import { z } from "zod";
import { apiCall } from "../../helpers/apiCall";

export const schema = z.object({
  headline: z.string().trim().min(5, "Add a short headline").max(100),
  bio: z.string().trim().min(30, "Tell us a bit more about yourself (at least 30 characters)").max(1000),
  subjects: z.string().trim().min(3, "List the subjects you can teach").max(200),
  experienceYears: z.number().int().min(0).max(60),
  qualifications: z.string().trim().max(500).default(""),
  // the CV is optional: leave it out (or send "") to apply without one
  cvKey: z.union([z.literal(""), z.string().regex(/^cv\/\d+\/[0-9a-f-]+\.(pdf|doc|docx)$/, "Invalid CV file")]).default(""),
  cvName: z.string().trim().max(120).default(""),
});

export type InputType = z.input<typeof schema>;
export type OutputType = { ok: true };

export const postTutorApply = (body: InputType) => apiCall<OutputType>("POST", "tutor/apply", schema.parse(body));