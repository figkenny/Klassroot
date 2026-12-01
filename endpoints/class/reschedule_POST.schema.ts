import { z } from "zod";
import { apiCall } from "../../helpers/apiCall";

export const schema = z.object({
  classId: z.number().int().positive(),
  startsAt: z.string().datetime({ offset: true }),
  durationMinutes: z.number().int().min(15).max(600),
  // leave blank to keep the current link
  joinLink: z
    .union([z.literal(""), z.string().trim().url("The class link must be a valid web address").startsWith("https://", "The class link must start with https://")])
    .default(""),
  // undefined keeps the current setting; null removes the automatic stop; a time sets it
  enrollUntil: z.string().datetime({ offset: true }).nullable().optional(),
});

export type InputType = z.input<typeof schema>;
export type OutputType = { ok: true };

export const postClassReschedule = (body: InputType) => apiCall<OutputType>("POST", "class/reschedule", schema.parse(body));