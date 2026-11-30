import { apiCall } from "../../helpers/apiCall";

export type TransferItem = {
  id: number;
  direction: "sent" | "received";
  amountKobo: number;
  otherName: string;
  note: string;
  createdAt: string;
};
export type OutputType = { items: TransferItem[] };

export const getTransferHistory = () => apiCall<OutputType>("GET", "transfer/history");
