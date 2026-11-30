import { apiCall } from "../../helpers/apiCall";

export type TicketItem = {
  id: number;
  kind: string;
  category: string;
  subject: string;
  message: string;
  status: string; // open | in_progress | resolved
  assignedToName: string | null;
  createdAt: string;
  updatedAt: string;
};

export type OutputType = { items: TicketItem[] };

export const getMyTickets = () => apiCall<OutputType>("GET", "support/mine");
