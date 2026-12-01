import { z } from "zod";
import { apiCall } from "../../helpers/apiCall";
import type { VoucherStatus } from "../../helpers/giftVouchers";

export const schema = z.object({
  filter: z.enum(["all", "active", "redeemed", "cancelled", "expired"]).default("all"),
  q: z.string().trim().max(60).default(""),
});
export type InputType = z.input<typeof schema>;

export type AdminVoucher = {
  id: number;
  code: string;
  amountKobo: number;
  status: VoucherStatus;
  source: string; // who it came from: a member's email, or the batch label
  issuedByAdmin: boolean;
  createdAt: string;
  expiresAt: string;
  redeemedAt: string | null;
  redeemedBy: string | null;
};

export type OutputType = {
  items: AdminVoucher[];
  // money you still owe in unredeemed, unexpired vouchers, and what has been redeemed so far
  summary: { outstandingKobo: number; outstandingCount: number; redeemedKobo: number; redeemedCount: number };
};

export const getAdminVouchers = (p: InputType) => {
  const q = new URLSearchParams({ filter: p.filter ?? "all", q: p.q ?? "" });
  return apiCall<OutputType>("GET", `admin/vouchers?${q.toString()}`);
};
