import { apiCall } from "../../helpers/apiCall";
import type { GroupSummary } from "../../helpers/groupTypes";

export type OutputType = {
  groups: GroupSummary[];
  // Gold credibility (or the Klassroot admin) is needed to start a group
  canCreate: boolean;
  credibilityScore: number;
};

export const getGroups = () => apiCall<OutputType>("GET", "group/list");
