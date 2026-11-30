// Klassroot gift vouchers: shared rules for the server, the screens and the automated tests.
// A voucher is a code worth a fixed amount. Someone buys it from their wallet (or the admin issues it), gives the code
// to a friend, and the friend redeems it into their own wallet.

export const MIN_VOUCHER_KOBO = 50_000; // ₦500
export const MAX_VOUCHER_KOBO = 10_000_000; // ₦100,000
export const MAX_PER_PURCHASE = 10;
export const MAX_PER_DAY = 30; // vouchers one member can buy in 24 hours
export const VOUCHER_VALID_MONTHS = 12;
export const MAX_ADMIN_BATCH = 200;
// wrong codes one member can try per hour before being slowed down
export const MAX_BAD_TRIES_PER_HOUR = 8;

// Klassroot's gifting fee: charged to the buyer on top of the voucher's value (the friend still gets the full value)
export const VOUCHER_FEE_PERCENT = 5;
export const voucherFeeKobo = (amountKobo: number): number => Math.round((amountKobo * VOUCHER_FEE_PERCENT) / 100);

export const VOUCHER_PRESETS_KOBO = [100_000, 200_000, 500_000, 1_000_000, 2_000_000, 5_000_000] as const;

// no 0/O/1/I so a code read out over the phone or typed from a picture is hard to get wrong
export const CODE_ALPHABET = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789";
const CODE_CHARS = 12;
const PREFIX = "KLAS";

export const validVoucherAmount = (kobo: number): boolean => Number.isInteger(kobo) && kobo >= MIN_VOUCHER_KOBO && kobo <= MAX_VOUCHER_KOBO;

// "KLAS-ABCD-EFGH-JKLM"
export const formatCode = (chars: string): string => `${PREFIX}-${chars.slice(0, 4)}-${chars.slice(4, 8)}-${chars.slice(8, 12)}`;

// Builds a new code. `pick(n)` returns a random whole number from 0 to n-1 (the server passes a secure generator).
export const makeCode = (pick: (n: number) => number): string => {
  let s = "";
  for (let i = 0; i < CODE_CHARS; i++) s += CODE_ALPHABET[pick(CODE_ALPHABET.length)];
  return formatCode(s);
};

// Accepts what people actually type: lower case, spaces, missing dashes, the KLAS prefix or not.
// Returns the canonical code, or null when it can't be a code.
export const normalizeCode = (input: string): string | null => {
  let s = input.toUpperCase().replace(/[^A-Z0-9]/g, "");
  if (s.startsWith(PREFIX) && s.length === CODE_CHARS + PREFIX.length) s = s.slice(PREFIX.length);
  if (s.length !== CODE_CHARS) return null;
  for (const ch of s) if (!CODE_ALPHABET.includes(ch)) return null;
  return formatCode(s);
};

export const expiryFrom = (now: Date, months: number = VOUCHER_VALID_MONTHS): Date => {
  const d = new Date(now.getTime());
  d.setUTCMonth(d.getUTCMonth() + months);
  return d;
};

export type VoucherStatus = "active" | "redeemed" | "cancelled" | "expired";

// What to show for a stored voucher: an active one past its date counts as expired
export const shownStatus = (v: { status: string; expiresAt: Date | string }, now: Date = new Date()): VoucherStatus => {
  if (v.status === "redeemed" || v.status === "cancelled") return v.status;
  return new Date(v.expiresAt).getTime() <= now.getTime() ? "expired" : "active";
};
