import { z } from "zod";
import { apiCall } from "../../helpers/apiCall";

export const schema = z.object({
  headline: z.string().trim().min(5, "Add a short headline").max(100),
  bio: z.string().trim().min(30, "Tell learners about yourself (at least 30 characters)").max(1000),
  experienceYears: z.number().int().min(0).max(60).nullable(),
  experience: z.string().trim().max(1500).default(""),
  qualifications: z.string().trim().max(1000).default(""),
  subjects: z.string().trim().min(3, "List the subjects you teach").max(200),
  sampleTitle: z.string().trim().max(100).default(""),
  sampleKind: z.enum(["text", "link", "file"]).nullable(),
  sampleText: z.string().trim().max(8000).nullable().default(null),
  sampleUrl: z.string().trim().max(500).nullable().default(null),
  sampleFileKey: z
    .string()
    .regex(/^tutor-sample\/\d+\/[0-9a-f-]+\.(pdf|mp4|webm|mov)$/)
    .nullable()
    .default(null),
});
export type InputType = z.input<typeof schema>;
export type OutputType = { ok: true };
export const postTutorProfile = (body: InputType) => apiCall<OutputType>("POST", "tutor/profile", schema.parse(body));