import { apiCall } from "../helpers/apiCall";
import type { AccountType, UserRole } from "../helpers/schema";

export type OutputType = {
  id: number;
  email: string;
  displayName: string;
  role: UserRole;
  accountType: AccountType;
  avatarUrl: string | null;
  balanceKobo: number;
  withdrawableKobo: number;
  isSupportAgent: boolean;
  financeRole?: "head" | "member" | null; // Finance Department: the head pays withdrawals; members handle payment complaints
  invitePercent: number; // what an inviter earns of what an invitee pays (0 = off)
  tutorBadge?: "blue" | "green" | null; // blue = approved tutor, still onboarding; green = platform fee paid
};

export const getMe = () => apiCall<OutputType>("GET", "me");