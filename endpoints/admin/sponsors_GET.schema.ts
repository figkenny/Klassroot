import { apiCall } from "../../helpers/apiCall";

export type AdminSponsorship = {
  id: number;
  sponsorName: string;
  memberName: string;
  memberEmail: string;
  title: string;
  description: string;
  amountKobo: number;
  status: "pending" | "approved" | "rejected";
  adminNote: string | null;
  competitionId: number | null;
  logoUrl?: string | null;
  createdAt: string;
};
export type OutputType = { items: AdminSponsorship[] };
export const getAdminSponsors = () => apiCall<OutputType>("GET", "admin/sponsors");
