import { formatLastSeen, isRecentlyActive } from "../helpers/presenceRules";
import styles from "./PresenceLabel.module.css";

// "● Online" in green, or "Last seen 12 min ago" in grey.
// A person is online if they are connected right now, or used Klassroot in the last few minutes.
export const PresenceLabel = ({ connected, lastSeenAt }: { connected: boolean; lastSeenAt?: string | null }) => {
  const online = connected || isRecentlyActive(lastSeenAt);
  return (
    <span className={`${styles.label} ${online ? styles.on : ""}`}>
      <span className={styles.dot} />
      {online ? "Online" : formatLastSeen(lastSeenAt)}
    </span>
  );
};
