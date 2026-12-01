import { z } from "zod";
import { apiCall } from "../../helpers/apiCall";

// One endpoint for the three account actions an admin can take on a member or tutor.
export const schema = z.discriminatedUnion("action", [
  z.object({
    action: z.literal("suspend"),
    userId: z.number().int().positive(),
    // when the suspension ends (ISO time, in the future, at most two years away)
    until: z.string().datetime({ offset: true }),
    reason: z.string().trim().min(3, "Say why the account is being suspended").max(300),
  }),
  z.object({ action: z.literal("lift"), userId: z.number().int().positive() }),
  z.object({
    action: z.literal("remove"),
    userId: z.number().int().positive(),
    reason: z.string().trim().min(3, "Say why the account is being removed").max(300),
    // the admin types the member's email to confirm
    confirmEmail: z.string().trim().min(3).max(200),
  }),
]);

export type InputType = z.infer<typeof schema>;
export type OutputType = { ok: true; state: "active" | "suspended" | "removed" };

export const postUserStatus = (body: InputType) => apiCall<OutputType>("POST", "admin/user_status", schema.parse(body));
