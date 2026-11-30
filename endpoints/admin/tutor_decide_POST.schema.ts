import { z } from "zod";
import { apiCall } from "../../helpers/apiCall";

export const schema = z
  .object({
    id: z.number().int().positive(),
    approve: z.boolean(),
    note: z.string().trim().max(500).default(""),
  })
  .refine((v) => v.approve || v.note.length >= 3, { message: "Tell the applicant why", path: ["note"] });

export type InputType = z.input<typeof schema>;
export type OutputType = { ok: true };

export const postTutorDecide = (body: InputType) => apiCall<OutputType>("POST", "admin/tutor_decide", schema.parse(body));