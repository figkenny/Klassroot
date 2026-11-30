import { z } from "zod";
import { apiCall } from "../../helpers/apiCall";

export const schema = z.object({ userId: z.coerce.number().int().positive() });
export type InputType = z.infer<typeof schema>;

export type MoneyKindTotal = { kind: string; totalKobo: number };
export type MoneyEntry = { id: number; kind: string; amountKobo: number; note: string | null; createdAt: string };
export type OutputType = {
  user: { id: number; name: string; email: string };
  byKind: MoneyKindTotal[];
  entries: MoneyEntry[];
};

export const getAdminMoneyUser = (userId: number) => apiCall<OutputType>("GET", `admin/money_user?userId=${userId}`);
