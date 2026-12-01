import { parseUsdToMicro } from "./offerwallMath";

// Pure rules for PayPal and USDT withdrawals (shared by the server and the automated tests).
export type AltMethod = "paypal" | "usdt";
export type UsdtNetwork = "TRC20" | "BEP20";
export const USDT_NETWORKS: UsdtNetwork[] = ["TRC20", "BEP20"];
export const MIN_NET_PAYOUT_MICRO = 1_000_000; // members must receive at least $1 after fees

export const isValidPaypalEmail = (v: string): boolean =>
  v.length <= 120 && /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(v);

// Format checks only (a wrong-but-well-formed address can't be detected here), so members must double-check.
export const isValidUsdtAddress = (network: UsdtNetwork, v: string): boolean =>
  network === "TRC20" ? /^T[1-9A-HJ-NP-Za-km-z]{33}$/.test(v) : /^0x[0-9a-fA-F]{40}$/.test(v);

// Naira (kobo) -> USD at the admin's rate, rounded DOWN, minus the fee. Returns null if not payable.
export const computeUsdPayout = (args: {
  amountKobo: number;
  koboPerUsd: number;
  feeUsdMicro: number;
}): { grossMicro: number; feeMicro: number; netMicro: number } | null => {
  if (args.koboPerUsd <= 0 || args.amountKobo <= 0 || args.feeUsdMicro < 0) return null;
  const grossMicro = Math.floor((args.amountKobo * 1_000_000) / args.koboPerUsd);
  const netMicro = grossMicro - args.feeUsdMicro;
  if (netMicro < MIN_NET_PAYOUT_MICRO) return null;
  return { grossMicro, feeMicro: args.feeUsdMicro, netMicro };
};

export const parseFeeUsdToMicro = (v: string | null | undefined): number => {
  const n = parseUsdToMicro(v ?? "0");
  return n !== null && n >= 0 && n <= 100_000_000 ? n : 0;
};