import { apiCall } from "../../helpers/apiCall";

export type DepositItem = { id: number; amountKobo: number; status: string; reference: string; createdAt: string };
export type OutputType = { items: DepositItem[]; withdrawableKobo: number; lockedKobo: number };

export const getWalletDeposits = () => apiCall<OutputType>("GET", "wallet/deposits");