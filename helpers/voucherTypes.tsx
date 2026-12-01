import type { VoucherStatus } from "./giftVouchers";

// A voucher as the person who bought it sees it (with its code).
export type VoucherView = {
  id: number;
  code: string;
  amountKobo: number;
  status: VoucherStatus;
  message: string;
  recipientName: string;
  createdAt: string;
  expiresAt: string;
  redeemedAt: string | null;
  redeemedByName: string | null;
};

// A voucher someone gave the signed-in member and they redeemed.
export type ReceivedVoucher = {
  id: number;
  amountKobo: number;
  redeemedAt: string;
  message: string;
  fromName: string;
};
