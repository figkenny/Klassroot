import { z } from "zod";
import { apiCall } from "../../helpers/apiCall";

// Group admins can add, remove, make admin, take admin away and rename. Anyone can leave.
export const schema = z.object({
  groupId: z.number().int().positive(),
  action: z.enum(["add", "remove", "make_admin", "remove_admin", "rename", "leave"]),
  userIds: z.array(z.number().int().positive()).max(100).optional(),
  userId: z.number().int().positive().optional(),
  name: z.string().trim().min(2, "Give the group a name").max(60, "The name is too long").optional(),
});
export type InputType = z.infer<typeof schema>;
export type OutputType = { ok: true };

export const postGroupMembers = (body: InputType) => apiCall<OutputType>("POST", "group/members", schema.parse(body));
