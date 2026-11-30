import { apiCall } from "../../helpers/apiCall";
import type { SocialPlatform, TaskAction } from "../../helpers/schema";

export type OutputType = {
  id: number;
  taskTitle: string;
  platform: SocialPlatform;
  action: TaskAction;
  targetUrl: string;
  workerName: string;
  workerEmail: string;
  proofText: string;
  proofUrl: string | null;
  proofImageUrl: string | null;
  workerKobo: number;
  createdAt: Date;
}[];

export const getPendingReviews = () => apiCall<OutputType>("GET", "review/pending");