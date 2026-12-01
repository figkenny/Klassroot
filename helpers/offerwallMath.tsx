// Pure money maths for offerwall rewards (shared by the server and the automated tests).
// Rewards are always calculated on the server from the provider's signed USD revenue.

// "0.5000" -> 500000 micro-USD. Returns null for anything that isn't a plain decimal number.
export const parseUsdToMicro = (value: string | null | undefined): number | null => {
  if (value === null || value === undefined) return null;
  const v = value.trim();
  if (!/^-?\d{1,9}(\.\d{1,8})?$/.test(v)) return null;
  return Math.round(Number(v) * 1_000_000);
};

// NGN per USD ("1500" or "1523.50") -> kobo per USD (integer). Returns 0 when not configured.
export const rateToKoboPerUsd = (rate: string | null | undefined): number => {
  const n = Number(rate);
  if (!Number.isFinite(n) || n <= 0 || n > 100000) return 0;
  return Math.round(n * 100);
};

// user reward (kobo) = revenue(USD) x share x rate. Rounded DOWN so we never overpay.
// Capped at maxKobo as a safety limit. Returns { kobo, capped }.
export const computeUserRewardKobo = (args: {
  usdMicro: number;
  shareBps: number;
  koboPerUsd: number;
  maxKobo: number;
}): { kobo: number; capped: boolean } => {
  if (args.usdMicro <= 0 || args.shareBps <= 0 || args.koboPerUsd <= 0) return { kobo: 0, capped: false };
  const product = BigInt(args.usdMicro) * BigInt(args.shareBps) * BigInt(args.koboPerUsd);
  const kobo = Number(product / (BigInt(1_000_000) * BigInt(10_000)));
  if (kobo > args.maxKobo) return { kobo: args.maxKobo, capped: true };
  return { kobo, capped: false };
};