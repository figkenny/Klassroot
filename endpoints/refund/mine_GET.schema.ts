import { apiCall } from "../../helpers/apiCall";

export type RefundItem = {
  id: number;
  kind: string;
  title: string;
  amountKobo: number;
  reason: string;
  status: string;
  adminNote: string | null;
  createdAt: string;
};
export type OutputType = { items: RefundItem[] };

export const getMyRefunds = () => apiCall<OutputType>("GET", "refund/mine");