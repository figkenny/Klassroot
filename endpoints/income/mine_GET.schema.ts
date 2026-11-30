import { apiCall } from "../../helpers/apiCall";
import type { IncomeKind } from "../../helpers/incomeRules";

export type IncomeSource = { kind: IncomeKind; totalKobo: number; monthKobo: number; todayKobo: number };
export type IncomeEntry = { id: number; kind: IncomeKind; amountKobo: number; note: string | null; createdAt: string };
export type OutputType = { todayKobo: number; monthKobo: number; allKobo: number; sources: IncomeSource[]; recent: IncomeEntry[] };

export const getMyIncome = () => apiCall<OutputType>("GET", "income/mine");
