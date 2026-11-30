import { apiCall } from "../../helpers/apiCall";

export type AgentRow = { userId: number; name: string; email: string; open: number; resolved: number; since: string };
export type OutputType = { items: AgentRow[] };

export const getSupportAgents = () => apiCall<OutputType>("GET", "admin/agents");