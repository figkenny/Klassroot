import { z } from "zod";
import { apiCall } from "../../helpers/apiCall";
import { GROUP_MAX_MEMBERS } from "../../helpers/groupTypes";

export const schema = z.object({
  name: z.string().trim().min(2, "Give the group a name").max(60, "The name is too long"),
  memberIds: z.array(z.number().int().positive()).max(GROUP_MAX_MEMBERS - 1).default([]),
});
export type InputType = z.input<typeof schema>;
export type OutputType = { groupId: number };

export const postGroupCreate = (body: InputType) => apiCall<OutputType>("POST", "group/create", schema.parse(body));
