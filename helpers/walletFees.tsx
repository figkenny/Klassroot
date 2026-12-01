// Klassroot's fees on moving money out. Shared by the server, the screens and the automated tests.

// Withdrawals: the member's balance is reduced by the full amount they ask for; the bank receives that amount minus the fee.
export const WITHDRAWAL_FEE_PERCENT = 8;
export const withdrawalFeeKobo = (amountKobo: number): number => Math.round((amountKobo * WITHDRAWAL_FEE_PERCENT) / 100);
export const withdrawalNetKobo = (amountKobo: number): number => amountKobo - withdrawalFeeKobo(amountKobo);

// Gift voucher money starts out locked (spendable on Klassroot only). A member can unlock it to withdrawable
// money by giving up this share to Klassroot.
export const VOUCHER_CASHOUT_FEE_PERCENT = 30;
export const MIN_CASHOUT_KOBO = 10_000; // ₦100
export const cashoutFeeKobo = (amountKobo: number): number => Math.round((amountKobo * VOUCHER_CASHOUT_FEE_PERCENT) / 100);
export const cashoutNetKobo = (amountKobo: number): number => amountKobo - cashoutFeeKobo(amountKobo);
