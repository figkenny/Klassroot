import { useQuery } from "@tanstack/react-query";
import { getNotifications } from "../endpoints/notifications/list_GET.schema";

// First page of notifications (+ unread count). Kept live by ChatInbox when something new arrives.
export const useNotifications = () =>
  useQuery({
    queryKey: ["notifications", "first"],
    queryFn: () => getNotifications(),
    staleTime: 30 * 1000,
  });