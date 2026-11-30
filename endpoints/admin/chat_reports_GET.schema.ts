import { apiCall } from "../../helpers/apiCall";

export type ChatReportRow = {
  id: number;
  kind: "message" | "group_message";
  messageId: number;
  reason: string;
  createdAt: string;
  reporterName: string;
  senderName: string;
  body: string;
  photoUrl: string | null;
  videoUrl: string | null;
  deleted: boolean;
  reportCount: number;
};
export type OutputType = { reports: ChatReportRow[] };

export const getAdminChatReports = () => apiCall<OutputType>("GET", "admin/chat_reports");
