import { z } from "zod";
import { apiCall } from "../../helpers/apiCall";

export const schema = z.object({ id: z.coerce.number().int().positive() });

export type InputType = z.infer<typeof schema>;

export type FinanceCaseMessage = { id: number; body: string; authorName: string; fromFinance: boolean; mine: boolean; createdAt: string };
export type OutputType = {
  id: number;
  subject: string;
  status: string;
  memberEmail: string | null;
  withdrawalId: number | null;
  openedByName: string;
  createdAt: string;
  isFinance: boolean;
  messages: FinanceCaseMessage[];
};

export const getFinanceCase = (id: number) => apiCall<OutputType>("GET", `finance/case?id=${id}`);
