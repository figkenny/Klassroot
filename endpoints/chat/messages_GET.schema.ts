import { z } from "zod";
import { apiCall } from "../../helpers/apiCall";
import type { AccountType, UserRole } from "../../helpers/schema";
import type { ChatMessage } from "../../helpers/chatTypes";

export const schema = z.object({
  withUserId: z.coerce.number().int().positive(),
});

export type InputType = z.infer<typeof schema>;

export type OutputType = {
  person: { id: number; displayName: string; role: UserRole; accountType: AccountType; avatarUrl: string | null; lastSeenAt?: string | null };
  messages: ChatMessage[];
};

export const getChatMessages = (withUserId: number) =>
  apiCall<OutputType>("GET", `chat/messages?withUserId=${withUserId}`);