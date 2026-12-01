import { apiCall } from "../../helpers/apiCall";
import type { PqBody } from "../../helpers/pastQuestions";

export type OutputType = {
  prices: { months: number; priceKobo: number }[];
  activeSubscribers: number;
  revenueKobo: number;
  questionsByBody: { body: PqBody; published: number; draft: number }[];
};

export const getAdminPqOverview = () => apiCall<OutputType>("GET", "admin/pq_overview");
