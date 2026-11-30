import { apiCall } from "../../helpers/apiCall";
import type { ReceivedVoucher, VoucherView } from "../../helpers/voucherTypes";

// cashableKobo: redeemed gift money still locked, which can be unlocked for withdrawal (with a fee)
export type OutputType = { cashableKobo: number; bought: VoucherView[]; received: ReceivedVoucher[] };

export const getMyVouchers = () => apiCall<OutputType>("GET", "voucher/mine");
