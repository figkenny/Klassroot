import { z } from "zod";
import { apiCall } from "../../helpers/apiCall";

export const schema = z.object({
  classId: z.number().int().positive(),
  studentId: z.number().int().positive(),
  reason: z.string().trim().max(300).default(""),
});

export type InputType = z.input<typeof schema>;
export type OutputType = { refundedKobo: number };

export const postRemoveStudent = (body: InputType) => apiCall<OutputType>("POST", "class/remove_student", schema.parse(body));