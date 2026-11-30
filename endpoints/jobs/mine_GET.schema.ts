import { apiCall } from "../../helpers/apiCall";
import type { JobCard } from "./list_GET.schema";

export type OutputType = { posted: JobCard[]; working: JobCard[]; earnedKobo: number };

export const getMyJobs = () => apiCall<OutputType>("GET", "jobs/mine");
