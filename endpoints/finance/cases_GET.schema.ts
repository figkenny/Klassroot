import { z } from "zod";
import { apiCall } from "../../helpers/apiCall";

export const schema = z.object({ status: z.enum(["open", "resolved"]).optional() });

export type InputType = z.infer<typeof schema>;

export type FinanceCaseRow = {
  id: number;
  subject: string;
  status: string;
  openedByName: string;
  memberEmail: string | null;
  withdrawalId: number | null;
  updatedAt: string;
  lastMessage: string;
};
export type OutputType = {
  // true for the Finance Department and admins (they see every case); false for support reps (only their own)
  isFinance: boolean;
  items: FinanceCaseRow[];
};

export const getFinanceCases = (status: "open" | "resolved") => apiCall<OutputType>("GET", `finance/cases?status=${status}`);
