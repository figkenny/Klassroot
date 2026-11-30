import { z } from "zod";
import { apiCall } from "../../helpers/apiCall";
import type { NewsItem } from "../../helpers/newsRules";

export const schema = z.object({
  before: z.coerce.number().int().positive().optional(),
  limit: z.coerce.number().int().min(1).max(30).default(15),
});

export type InputType = z.input<typeof schema>;
export type OutputType = { items: NewsItem[]; hasMore: boolean };

export const getNews = (opts: { before?: number; limit?: number } = {}) => {
  const p = new URLSearchParams();
  if (opts.before) p.set("before", String(opts.before));
  if (opts.limit) p.set("limit", String(opts.limit));
  const qs = p.toString();
  return apiCall<OutputType>("GET", qs ? `news/list?${qs}` : "news/list");
};
