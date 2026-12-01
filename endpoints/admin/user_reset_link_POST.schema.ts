import { z } from "zod";
import { apiCall } from "../../helpers/apiCall";

export const schema = z.object({ userId: z.number().int().positive() });
export type InputType = z.infer<typeof schema>;
export type OutputType = { link: string; expiresInHours: number; name: string };
export const postUserResetLink = (body: InputType) => apiCall<OutputType>("POST", "admin/user_reset_link", schema.parse(body));