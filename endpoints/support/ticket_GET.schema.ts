import { z } from "zod";
import { apiCall } from "../../helpers/apiCall";

export const schema = z.object({ id: z.coerce.number().int().positive() });

export type InputType = z.infer<typeof schema>;

export type TicketMessage = { id: number; body: string; isStaff: boolean; authorName: string; createdAt: string };
export type OutputType = {
  id: number;
  kind: string;
  category: string;
  subject: string;
  status: string;
  createdAt: string;
  updatedAt: string;
  userName: string;
  assignedToId: number | null;
  assignedToName: string | null;
  messages: TicketMessage[];
  isOwner: boolean;
  canStaff: boolean;
  isAdmin: boolean;
};

export const getTicket = (id: number) => apiCall<OutputType>("GET", `support/ticket?id=${id}`);