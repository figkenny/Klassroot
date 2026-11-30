import { apiCall } from "../../helpers/apiCall";
import type { SocialPlatform, TaskAction } from "../../helpers/schema";

export type OutputType = {
  id: number;
  platform: SocialPlatform;
  action: TaskAction;
  title: string;
  instructions: string;
  targetUrl: string;
  customCommentText: string | null;
  rewardKobo: number;
  slotsLeft: number;
}[];

export const getWorkerTasks = () => apiCall<OutputType>("GET", "worker/tasks");