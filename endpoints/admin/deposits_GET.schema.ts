import { z } from "zod";
import { apiCall } from "../../helpers/apiCall";

export const schema = z.object({
  status: z.enum(["confirmed", "pending", "rejected", "all"]).default("confirmed"),
  q: z.string().trim().max(100).default(""),
  page: z.coerce.number().int().min(1).default(1),
});
export type InputType = z.input<typeof schema>;

export type DepositRecord = {
  id: number;
  userId: number;
  userName: string;
  userEmail: string;
  amountKobo: number;
  status: "confirmed" | "pending" | "rejected";
  method: string; // paystack, flutterwave or manual
  reference: string;
  createdAt: Date;
  processedAt: Date | null;
};
export type OutputType = {
  items: DepositRecord[];
  total: number;
  page: number;
  pageSize: number;
  sumKobo: number; // total of every deposit that matches the filter
};

export const getAdminDeposits = (p: InputType) => {
  const q = new URLSearchParams({ status: p.status ?? "confirmed", q: p.q ?? "", page: String(p.page ?? 1) });
  return apiCall<OutputType>("GET", `admin/deposits?${q.toString()}`);
};
