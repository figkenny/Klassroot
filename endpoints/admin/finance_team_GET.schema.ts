import { apiCall } from "../../helpers/apiCall";

export type FinanceMemberRow = { userId: number; name: string; email: string; role: "head" | "member"; since: string };
export type OutputType = { items: FinanceMemberRow[] };

export const getFinanceTeam = () => apiCall<OutputType>("GET", "admin/finance_team");
