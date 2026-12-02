import { z } from "zod";
import { apiCall } from "../../helpers/apiCall";

export const schema = z.object({ programId: z.number().int().positive(), message: z.string().trim().max(500).default("") });
export type InputType = z.input<typeof schema>;
export type OutputType = { sent: number; failed: number };

export const postAdminHolidayRemind = (body: InputType) => apiCall<OutputType>("POST", "admin/holiday_remind", schema.parse(body));
