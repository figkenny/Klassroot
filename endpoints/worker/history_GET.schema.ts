import { apiCall } from "../../helpers/apiCall";
import type { SocialPlatform, SubmissionStatus, TaskAction, WithdrawalStatus } from "../../helpers/schema";

export type OutputType = {
  submissions: {
    id: number;
    taskTitle: string;
    platform: SocialPlatform;
    action: TaskAction;
    status: SubmissionStatus;
    workerKobo: number;
    rated: boolean;
    createdAt: Date;
  }[];
  withdrawals: {
    id: number;
    amountKobo: number;
    feeKobo: number;
    bankName: string;
    accountNumber: string;
    status: WithdrawalStatus;
    createdAt: Date;
  }[];
};

export const getWorkerHistory = () => apiCall<OutputType>("GET", "worker/history");