import { z } from "zod";
import { apiCall } from "../../helpers/apiCall";

export const schema = z.object({
  q: z.string().trim().max(80).optional(),
  page: z.coerce.number().int().min(0).max(1000).optional(),
});
export type InputType = z.infer<typeof schema>;

export type PayoutRow = {
  id: number;
  userId: number;
  userName: string;
  userEmail: string;
  amountKobo: number; // what was sent to the member
  feeKobo: number;
  requestedKobo: number;
  method: string;
  bankName: string;
  accountNumber: string;
  accountName: string;
  payoutUsdMicro: number | null;
  requestedAt: string;
  paidAt: string | null;
};
export type OutputType = { payouts: PayoutRow[]; hasMore: boolean; totalKobo: number; count: number };

export const getAdminPayouts = (p: InputType) => {
  const qs = new URLSearchParams();
  if (p.q) qs.set("q", p.q);
  if (p.page) qs.set("page", String(p.page));
  return apiCall<OutputType>("GET", `admin/payouts?${qs.toString()}`);
};
