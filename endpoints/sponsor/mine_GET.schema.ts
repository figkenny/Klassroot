import { apiCall } from "../../helpers/apiCall";

export type MySponsorship = {
  id: number;
  sponsorName: string;
  title: string;
  amountKobo: number;
  status: "pending" | "approved" | "rejected";
  adminNote: string | null;
  competitionId: number | null;
  createdAt: string;
};
export type OutputType = { items: MySponsorship[] };
export const getMySponsorships = () => apiCall<OutputType>("GET", "sponsor/mine");
