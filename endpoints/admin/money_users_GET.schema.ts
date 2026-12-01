import { z } from "zod";
import { apiCall } from "../../helpers/apiCall";

export const schema = z.object({
  q: z.string().trim().max(80).optional(),
  page: z.coerce.number().int().min(0).max(1000).optional(),
});
export type InputType = z.infer<typeof schema>;

export type MoneyUserRow = { userId: number; name: string; email: string; incomeKobo: number; spentKobo: number };
export type OutputType = { users: MoneyUserRow[]; hasMore: boolean };

export const getAdminMoneyUsers = (p: InputType) => {
  const qs = new URLSearchParams();
  if (p.q) qs.set("q", p.q);
  if (p.page) qs.set("page", String(p.page));
  return apiCall<OutputType>("GET", `admin/money_users?${qs.toString()}`);
};
