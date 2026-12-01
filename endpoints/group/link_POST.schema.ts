import { z } from "zod";
import { apiCall } from "../../helpers/apiCall";

// Group admins make, replace or switch off the group's join link.
export const schema = z.object({ groupId: z.number().int().positive(), action: z.enum(["create", "reset", "disable"]) });
export type InputType = z.infer<typeof schema>;
export type OutputType = { code: string | null };

export const postGroupLink = (body: InputType) => apiCall<OutputType>("POST", "group/link", schema.parse(body));
