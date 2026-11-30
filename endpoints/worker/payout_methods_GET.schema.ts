import { apiCall } from "../../helpers/apiCall";

export type PayoutMethod = { method: "paypal" | "usdt"; label: string; feeUsd: number; networks: string[] };
export type OutputType = { methods: PayoutMethod[]; nairaPerUsd: number | null };

export const getPayoutMethods = () => apiCall<OutputType>("GET", "worker/payout_methods");