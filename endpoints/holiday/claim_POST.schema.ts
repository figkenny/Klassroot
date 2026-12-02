import { z } from "zod";
import { apiCall } from "../../helpers/apiCall";

// Paystack references (HOL-…) and bank-transfer sign-ups added by the admin (CASH-…)
export const HOLIDAY_REF = /^(HOL-[A-Z0-9]{12}|CASH-[A-Z0-9_-]{10})$/;

export const schema = z.object({ reference: z.string().trim().regex(HOLIDAY_REF, "That isn't a valid registration reference") });
export type InputType = z.infer<typeof schema>;
export type OutputType = { classroomId: number; title: string; childName: string };

export const postHolidayClaim = (body: InputType) => apiCall<OutputType>("POST", "holiday/claim", schema.parse(body));
