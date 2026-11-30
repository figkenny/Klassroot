import { apiCall } from "../../helpers/apiCall";

export type BankOption = { code: string; name: string };
export type OutputType = { banks: BankOption[] };

export const getBanks = () => apiCall<OutputType>("GET", "bank/list");