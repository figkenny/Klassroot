import { apiCall } from "../../helpers/apiCall";

export type FinanceWithdrawal = {
  id: number;
  userName: string;
  userEmail: string;
  bankName: string;
  bankCode: string | null; // Paystack bank code, when known
  accountNumber: string;
  accountName: string;
  method: string; // "bank" | "paypal" | "usdt"
  amountKobo: number; // what to PAY: the request minus the withdrawal fee
  requestedKobo: number; // what the member asked for (and what left their balance)
  feeKobo: number; // Klassroot's withdrawal fee
  payoutUsd: number | null;
  createdAt: string;
};
export type OutputType = {
  role: "head" | "member" | null;
  isAdmin: boolean;
  canPay: boolean;
  items: FinanceWithdrawal[];
  totalKobo: number;
};

export const getFinanceQueue = () => apiCall<OutputType>("GET", "finance/queue");
