import { apiCall } from "../../helpers/apiCall";
import type { learningOverview } from "../../helpers/study";

export type OutputType = Awaited<ReturnType<typeof learningOverview>>;
export const getLearningOverview = () => apiCall<OutputType>("GET", "study/overview");