import { apiCall } from "../../helpers/apiCall";

export type OutputType = {
  code: string;
  rewardKobo: number;
  items: { name: string; status: "pending" | "rewarded"; rewardKobo: number; createdAt: string }[];
  totalEarnedKobo: number;
};

export const getMyReferrals = () => apiCall<OutputType>("GET", "referrals/mine");