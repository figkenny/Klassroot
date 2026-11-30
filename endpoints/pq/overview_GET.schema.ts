import { apiCall } from "../../helpers/apiCall";
import type { PqCatalogBody, PqAttemptSummary } from "../../helpers/pqTypes";

export type OutputType = {
  subscribed: boolean;
  isAdmin: boolean;
  expiresAt: string | null;
  prices: { months: number; priceKobo: number }[];
  catalog: PqCatalogBody[];
  attempts: PqAttemptSummary[];
};

export const getPqOverview = () => apiCall<OutputType>("GET", "pq/overview");
