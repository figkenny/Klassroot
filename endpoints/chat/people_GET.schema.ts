import { z } from "zod";
import { apiCall } from "../../helpers/apiCall";
import type { AccountType, UserRole } from "../../helpers/schema";

export const schema = z.object({
  q: z.string().trim().max(60).optional(),
});

export type InputType = z.infer<typeof schema>;

export type ChatPerson = {
  id: number;
  displayName: string;
  role: UserRole;
  accountType: AccountType;
  avatarUrl: string | null;
  lastMessage: { body: string; createdAt: string; fromMe: boolean } | null;
  unread: number;
  // when this person last used Klassroot (ISO), if known
  lastSeenAt?: string | null;
};

export type OutputType = {
  people: ChatPerson[];
  totalUnread: number;
  // everyone on Klassroot except the caller (so the list can say there are more people than it shows)
  totalMembers?: number;
};

export const getChatPeople = (q?: string) =>
  apiCall<OutputType>("GET", q ? `chat/people?q=${encodeURIComponent(q)}` : "chat/people");