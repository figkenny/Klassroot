import { Radio } from "lucide-react";
import { useRealtimePresenceCount } from "./FlootRealtimeProvider";
import { channels } from "../helpers/realtimeChannels";
import styles from "./ClassesView.module.css";

// "N in class now" for a class card. Counts people who have that class's discussion open (updates about every 30 seconds).
// Only mounted for classes the viewer teaches or has joined, since those are the only ones they are allowed to watch.
export const ClassLiveCount = ({ classId }: { classId: number }) => {
  const n = useRealtimePresenceCount(channels.presenceBatchOf(classId));
  return (
    <span className={styles.live}>
      <Radio size={14} /> {n} in class now
    </span>
  );
};
