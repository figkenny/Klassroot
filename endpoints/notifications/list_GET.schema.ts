import { z } from "zod";
import { apiCall } from "../../helpers/apiCall";

export const schema = z.object({
  before: z.coerce.number().int().positive().optional(),
});

export type InputType = z.infer<typeof schema>;

export type NotificationItem = {
  id: number;
  type: string;
  title: string;
  body: string;
  link: string | null;
  read: boolean;
  createdAt: string;
};

export type OutputType = {
  items: NotificationItem[];
  unread: number;
  hasMore: boolean;
};

export const getNotifications = (before?: number) =>
  apiCall<OutputType>("GET", before ? `notifications/list?before=${before}` : "notifications/list");