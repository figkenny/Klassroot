import { z } from "zod";
import { apiCall } from "../../helpers/apiCall";

export const schema = z.object({
  scope: z.enum(["browse", "mine"]).optional(),
  category: z.string().max(40).optional(),
  q: z.string().trim().max(60).optional(),
  page: z.coerce.number().int().min(0).max(1000).optional(),
});

export type InputType = z.infer<typeof schema>;

export type ServiceCard = {
  id: number;
  title: string;
  description: string;
  category: string;
  priceKobo: number;
  deliveryHours: number;
  active: boolean;
  providerId: number;
  providerName: string;
  isMine: boolean;
};
export type OutputType = { services: ServiceCard[]; hasMore: boolean };

export const getServices = (p: InputType) => {
  const qs = new URLSearchParams();
  if (p.scope) qs.set("scope", p.scope);
  if (p.category) qs.set("category", p.category);
  if (p.q) qs.set("q", p.q);
  if (p.page) qs.set("page", String(p.page));
  return apiCall<OutputType>("GET", `services/list?${qs.toString()}`);
};
