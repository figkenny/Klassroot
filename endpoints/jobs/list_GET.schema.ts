import { z } from "zod";
import { apiCall } from "../../helpers/apiCall";

export const schema = z.object({
  category: z.string().max(40).optional(),
  q: z.string().trim().max(60).optional(),
  page: z.coerce.number().int().min(0).max(1000).optional(),
});

export type InputType = z.infer<typeof schema>;

export type JobCard = {
  id: number;
  title: string;
  category: string;
  priceKobo: number;
  neededBy: string | null;
  status: string;
  createdAt: string;
  posterId: number;
  posterName: string;
  workerName: string | null;
  bidCount: number;
  isMine: boolean;
  myBidHours: number | null;
  agreedHours: number | null;
  dueAt: string | null;
};
export type OutputType = { jobs: JobCard[]; hasMore: boolean };

export const getJobs = (p: InputType) => {
  const qs = new URLSearchParams();
  if (p.category) qs.set("category", p.category);
  if (p.q) qs.set("q", p.q);
  if (p.page) qs.set("page", String(p.page));
  return apiCall<OutputType>("GET", `jobs/list?${qs.toString()}`);
};
