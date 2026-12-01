import { apiCall } from "../../helpers/apiCall";
import type { NewsCategory } from "../../helpers/newsRules";

export type AdminNewsItem = {
  id: number;
  title: string;
  body: string;
  category: NewsCategory;
  pinned: boolean;
  published: boolean;
  publishedAt: string;
  updatedAt: string;
  imageUrl?: string | null;
  videoUrl?: string | null;
};
export type OutputType = { items: AdminNewsItem[] };

export const getAdminNews = () => apiCall<OutputType>("GET", "admin/news");
