import { platformRules } from "./platformRules";

// The task price is split: the owner keeps ownerFeePercent, the worker gets the rest.
export function splitReward(priceKobo: number) {
  const feeKobo = Math.floor((priceKobo * platformRules.ownerFeePercent) / 100);
  return { feeKobo, workerKobo: priceKobo - feeKobo };
}