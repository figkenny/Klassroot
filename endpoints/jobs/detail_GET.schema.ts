import { z } from "zod";
import { apiCall } from "../../helpers/apiCall";

export const schema = z.object({ jobId: z.coerce.number().int().positive() });

export type InputType = z.infer<typeof schema>;

export type JobBid = { id: number; workerId: number; workerName: string; hours: number; message: string; createdAt: string };

export type OutputType = {
  id: number;
  title: string;
  description: string;
  category: string;
  priceKobo: number;
  neededBy: string | null;
  status: string;
  createdAt: string;
  posterId: number;
  posterName: string;
  workerId: number | null;
  workerName: string | null;
  isPoster: boolean;
  isWorker: boolean;
  isAdmin: boolean;
  // the poster and admins see every bid; a worker sees only their own
  bids: JobBid[];
  agreedHours: number | null;
  dueAt: string | null;
  feeKobo: number;
  workerKobo: number;
  submittedAt: string | null;
  submitNote: string | null;
  fileName: string | null;
  fileSize: number | null;
  autoReleaseAt: string | null;
  revisions: number;
  maxRevisions: number;
  revisionNote: string | null;
  disputeReason: string | null;
  disputedByMe: boolean;
  resolution: string | null;
  canRefundOverdue: boolean;
  // the poster can download only after paying; the worker and admins any time
  canDownload: boolean;
};

export const getJob = (jobId: number) => apiCall<OutputType>("GET", `jobs/detail?jobId=${jobId}`);
