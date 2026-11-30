import { apiCall } from "../../helpers/apiCall";

export type AliasRow = { userId: number; name: string; email: string; alias: string; isAgent: boolean; isFinance: boolean };
export type OutputType = { items: AliasRow[] };

export const getAliasList = () => apiCall<OutputType>("GET", "admin/aliases");
