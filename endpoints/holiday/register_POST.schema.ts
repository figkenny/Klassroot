import { z } from "zod";
import { apiCall } from "../../helpers/apiCall";

export const schema = z.object({
  programId: z.number().int().positive(),
  parentName: z.string().trim().min(2, "Enter your name").max(80),
  parentEmail: z.string().trim().email("Enter a valid email address").max(120),
  parentPhone: z
    .string()
    .trim()
    .regex(/^\+?[0-9 ()-]{10,18}$/, "Enter a valid phone number, e.g. 0803 123 4567"),
  childName: z.string().trim().min(2, "Enter your child's name").max(80),
  childAge: z.number().int().min(3, "Enter your child's age").max(19, "Enter your child's age"),
  notes: z.string().trim().max(500).optional(),
});

export type InputType = z.infer<typeof schema>;
export type OutputType = { link: string; reference: string };

export const postHolidayRegister = (body: InputType) => apiCall<OutputType>("POST", "holiday/register", schema.parse(body));
