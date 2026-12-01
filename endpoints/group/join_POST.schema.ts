import { z } from "zod";
import { apiCall } from "../../helpers/apiCall";

export const schema = z.object({ code: z.string().trim().min(6).max(40) });
export type InputType = z.infer<typeof schema>;
export type OutputType = { groupId: number; alreadyMember: boolean };

export const postGroupJoin = (body: InputType) => apiCall<OutputType>("POST", "group/join", schema.parse(body));
