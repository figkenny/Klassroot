import { apiCall } from "../../helpers/apiCall";

// What a member's invite network looks like: who invited them, and who they invited with each person's role.
export type InviteRole = "member" | "tutor" | "tutor_training" | "applicant" | "klassroot";

export type OutputType = {
  invitedBy: { name: string; role: InviteRole; avatarUrl: string | null; joinedAt: string } | null;
  invitees: { name: string; role: InviteRole; avatarUrl: string | null; joinedAt: string }[];
  counts: { total: number; tutors: number; members: number };
};

export const getInviteNetwork = () => apiCall<OutputType>("GET", "referrals/network");
