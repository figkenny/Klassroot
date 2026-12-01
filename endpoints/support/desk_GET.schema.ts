import { z } from "zod";
import { apiCall } from "../../helpers/apiCall";

export const schema = z.object({
  view: z.enum(["unassigned", "mine", "open", "resolved"]).default("open"),
});

export type InputType = z.input<typeof schema>;
export type DeskItem = {
  id: number;
  kind: string;
  category: string;
  subject: string;
  status: string;
  userName: string;
  assignedToName: string | null;
  createdAt: string;
  updatedAt: string;
};
export type OutputType = {
  items: DeskItem[];
  counts: { unassigned: number; mine: number; open: number };
  isAdmin: boolean;
};

export const getDesk = (view: "unassigned" | "mine" | "open" | "resolved") => apiCall<OutputType>("GET", `support/desk?view=${view}`);