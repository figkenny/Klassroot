import { z } from "zod";
import { apiCall } from "../../helpers/apiCall";

export const schema = z.object({ filter: z.enum(["disputed", "active", "all"]).optional() });

export type InputType = z.infer<typeof schema>;

export type AdminJob = {
  id: number;
  title: string;
  status: string;
  priceKobo: number;
  feeKobo: number;
  posterName: string;
  posterEmail: string;
  workerName: string | null;
  workerEmail: string | null;
  disputeReason: string | null;
  disputedBy: string | null;
  submitNote: string | null;
  hasFile: boolean;
  createdAt: string;
};

export type OutputType = { jobs: AdminJob[]; heldKobo: number; disputedCount: number; paidFeeKobo: number };

export const getAdminJobs = (filter: "disputed" | "active" | "all") => apiCall<OutputType>("GET", `admin/jobs?filter=${filter}`);
