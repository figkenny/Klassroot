import { apiCall } from "../../helpers/apiCall";
import type { SocialPlatform, TaskAction } from "../../helpers/schema";

export type OutputType = {
  stats: { workers: number; employers: number; ownerFeeKobo: number; paidOutKobo: number; depositedKobo: number; withdrawableKobo: number; ownerAvailableKobo: number };
  paymentInstructions: string;
  payments: { paystackConnected: boolean };
  referralRewardKobo: number;
  deposits: {
    id: number;
    amountKobo: number;
    reference: string;
    userName: string;
    userEmail: string;
    createdAt: Date;
  }[];
  withdrawals: {
    id: number;
    amountKobo: number; // what to PAY (request minus the withdrawal fee)
    requestedKobo: number;
    feeKobo: number;
    bankName: string;
    accountNumber: string;
    accountName: string;
    method: string;
    payoutUsd: number | null;
    userName: string;
    userEmail: string;
    createdAt: Date;
  }[];
  invites: {
    id: number;
    email: string;
    displayName: string;
    token: string;
    claimed: boolean;
    createdAt: Date;
  }[];
  offers: {
    id: number;
    title: string;
    platform: SocialPlatform;
    action: TaskAction;
    priceKobo: number;
    slotsTotal: number;
    used: number;
  }[];
};

export const getAdminOverview = () => apiCall<OutputType>("GET", "admin/overview");