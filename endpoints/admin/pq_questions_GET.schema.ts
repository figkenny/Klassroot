import { z } from "zod";
import { apiCall } from "../../helpers/apiCall";
import type { PqBankItem } from "../../helpers/pqTypes";

export const schema = z.object({
  body: z.enum(["all", "waec", "neco", "jamb", "post_utme"]).default("all"),
  subject: z.string().trim().max(60).default(""),
  status: z.enum(["all", "published", "draft"]).default("all"),
  q: z.string().trim().max(60).default(""),
});

export type InputType = z.input<typeof schema>;
export type OutputType = { items: PqBankItem[]; total: number };

export const getAdminPqQuestions = (p: InputType) => {
  const q = new URLSearchParams({ body: p.body ?? "all", subject: p.subject ?? "", status: p.status ?? "all", q: p.q ?? "" });
  return apiCall<OutputType>("GET", `admin/pq_questions?${q.toString()}`);
};
