import { useRealtimePresence } from "../components/FlootRealtimeProvider";
import { channels } from "./realtimeChannels";

// Ids of members connected to Klassroot right now (live, batched about every 30 seconds).
export const useOnlineIds = (): Set<string> => {
  const members = useRealtimePresence(channels.presenceBatchOf("online"));
  return new Set(members);
};
