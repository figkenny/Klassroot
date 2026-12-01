import { apiCall } from "../../helpers/apiCall";
import type { SpendKey } from "../../helpers/spendRules";

export type SpendSource = { key: SpendKey; totalKobo: number; monthKobo: number; todayKobo: number };
export type SpendEntry = { id: number; key: SpendKey; amountKobo: number; note: string | null; createdAt: string };
export type OutputType = { todayKobo: number; monthKobo: number; allKobo: number; sources: SpendSource[]; recent: SpendEntry[] };

export const getMySpending = () => apiCall<OutputType>("GET", "income/spending");
