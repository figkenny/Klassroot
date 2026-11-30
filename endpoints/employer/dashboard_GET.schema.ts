import { apiCall } from "../../helpers/apiCall";
import type { DepositStatus, SocialPlatform, TaskAction, TaskStatus } from "../../helpers/schema";

export type OutputType = {
  balanceKobo: number;
  paymentInstructions: string;
  tasks: {
    id: number;
    title: string;
    platform: SocialPlatform;
    action: TaskAction;
    priceKobo: number;
    slotsTotal: number;
    used: number;
    pending: number;
    status: TaskStatus;
  }[];
  deposits: {
    id: number;
    amountKobo: number;
    reference: string;
    status: DepositStatus;
    createdAt: Date;
  }[];
};

export const getEmployerDashboard = () => apiCall<OutputType>("GET", "employer/dashboard");