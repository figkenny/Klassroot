import { JOB_CATEGORIES, MAX_JOB_KOBO, MIN_JOB_KOBO } from "./jobRules";

// Pure rules for the Services marketplace (browser-safe: no database imports).
export const SERVICE_CATEGORIES = JOB_CATEGORIES;
export const MIN_SERVICE_KOBO = MIN_JOB_KOBO; // ₦500
export const MAX_SERVICE_KOBO = MAX_JOB_KOBO; // ₦500,000
export const SERVICE_FEE_PERCENT = 25;
export const MAX_ACTIVE_SERVICES = 10;
export const MAX_SERVICE_HOURS = 24 * 30;

// Klassroot keeps 25% of a service fee (held in escrow); the provider receives the rest.
export const splitServicePrice = (priceKobo: number) => {
  const feeKobo = Math.round((priceKobo * SERVICE_FEE_PERCENT) / 100);
  return { feeKobo, workerKobo: priceKobo - feeKobo };
};
