import { z } from "zod";
import { apiCall } from "../../helpers/apiCall";

// a sign-up for a parent who paid by bank transfer instead of Paystack
export const schema = z.object({
  programId: z.number().int().positive(),
  childName: z.string().trim().min(2).max(80),
  childAge: z.number().int().min(3).max(19),
  parentName: z.string().trim().min(2).max(80),
  parentPhone: z.string().trim().regex(/^\+?[0-9 ()-]{10,18}$/, "Enter a valid phone number"),
  parentEmail: z.string().trim().max(120).default("").refine((v) => !v || /^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(v), "Enter a valid email or leave it empty"),
  amountKobo: z.number().int().min(0).max(100_000_000),
});
export type InputType = z.input<typeof schema>;
export type OutputType = { reference: string };

export const postAdminHolidayAdd = (body: InputType) => apiCall<OutputType>("POST", "admin/holiday_add", schema.parse(body));
