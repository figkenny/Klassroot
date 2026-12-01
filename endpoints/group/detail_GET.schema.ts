import { z } from "zod";
import { apiCall } from "../../helpers/apiCall";
import type { GroupMember, GroupMessage, GroupRole } from "../../helpers/groupTypes";

export const schema = z.object({ groupId: z.coerce.number().int().positive() });
export type InputType = z.infer<typeof schema>;

export type OutputType = {
  group: { id: number; name: string; createdBy: number };
  myRole: GroupRole;
  members: GroupMember[];
  messages: GroupMessage[];
  // the join link's code; only sent to group admins (null = no link yet)
  inviteCode?: string | null;
};

export const getGroup = (groupId: number) => apiCall<OutputType>("GET", `group/detail?groupId=${groupId}`);
