import { apiCall } from "../../helpers/apiCall";

export type OwnerWithdrawal = {
  id: number;
  amountKobo: number;
  bankName: string;
  accountNumber: string;
  accountName: string;
  status: "pending" | "paid" | "cancelled";
  createdAt: Date;
  processedAt: Date | null;
};

export type OutputType = {
  earnedKobo: number; // everything Klassroot has earned
  setAsideKobo: number; // already withdrawn or waiting to be paid
  availableKobo: number; // what can still be withdrawn
  items: OwnerWithdrawal[];
};

export const getOwnerWithdrawals = () => apiCall<OutputType>("GET", "admin/owner_withdrawals");
