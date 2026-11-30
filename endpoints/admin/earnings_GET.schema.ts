import { z } from "zod";
import { apiCall } from "../../helpers/apiCall";

const date = z.string().regex(/^\d{4}-\d{2}-\d{2}$/).optional().or(z.literal("").transform(() => undefined));
export const schema = z.object({
  source: z.enum(["all", "class", "course", "exam", "certificate", "quiz", "offerwall", "task", "invite", "tutor_fee", "voucher_fee", "withdrawal_fee", "cashout_fee", "pq_subscription", "tutor_recruit", "job"]).default("all"),
  from: date,
  to: date,
  q: z.string().trim().max(100).default(""),
  page: z.coerce.number().int().min(1).default(1),
});
export type InputType = z.input<typeof schema>;

export type EarningRow = {
  source: string;
  label: string;
  fromName: string;
  fromId: number | null;
  toName: string | null;
  grossKobo: number;
  shareKobo: number;
  percent: number; // the share of what was paid, e.g. 25
  at: string | null;
  counted: boolean;
  note: string;
};
export type OutputType = {
  items: EarningRow[];
  total: number;
  page: number;
  pageSize: number;
  summary: { todayKobo: number; monthKobo: number; allKobo: number };
  bySource: { source: string; count: number; grossKobo: number; shareKobo: number; percent: number }[];
  notCounted: { count: number; shareKobo: number };
};

export const getAdminEarnings = (p: InputType) => {
  const q = new URLSearchParams({ source: p.source ?? "all", q: p.q ?? "", page: String(p.page ?? 1) });
  if (p.from) q.set("from", p.from);
  if (p.to) q.set("to", p.to);
  return apiCall<OutputType>("GET", `admin/earnings?${q.toString()}`);
};