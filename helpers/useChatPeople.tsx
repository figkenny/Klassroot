import { useQuery } from "@tanstack/react-query";
import { getChatPeople } from "../endpoints/chat/people_GET.schema";

// People you can message (plus last message and unread counts). The empty-search
// version is shared by the header badge and the Messages page.
export const useChatPeople = (q: string = "") =>
  useQuery({
    queryKey: ["chat", "people", q],
    queryFn: () => getChatPeople(q),
    placeholderData: (prev) => prev,
    staleTime: 30 * 1000,
  });