import { apiCall } from "../../helpers/apiCall";

export type AuditItem = {
  id: number;
  action: string;
  actorName: string | null;
  targetType: string | null;
  targetId: string | null;
  detail: string | null;
  createdAt: string;
};

export type OutputType = { items: AuditItem[] };

export const getAuditLog = () => apiCall<OutputType>("GET", "admin/audit");