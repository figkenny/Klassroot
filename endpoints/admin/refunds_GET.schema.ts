import { apiCall } from "../../helpers/apiCall";

export type AdminRefund = {
  id: number;
  kind: string;
  title: string;
  studentName: string;
  amountKobo: number;
  reason: string;
  status: string;
  adminNote: string | null;
  createdAt: string;
};
export type OutputType = { items: AdminRefund[] };

export const getAdminRefunds = () => apiCall<OutputType>("GET", "admin/refunds");