import { useEffect, useState } from "react";
import { Clock } from "lucide-react";
import styles from "./LagosClock.module.css";

const TZ = "Africa/Lagos";
const dateFmt = new Intl.DateTimeFormat("en-NG", { timeZone: TZ, weekday: "short", day: "numeric", month: "short", year: "numeric" });
const timeFmt = new Intl.DateTimeFormat("en-NG", { timeZone: TZ, hour: "numeric", minute: "2-digit", second: "2-digit", hour12: true });

// Date and time in Lagos, Nigeria (WAT), whatever the device's own time zone is.
export const LagosClock = ({ className }: { className?: string }) => {
  const [now, setNow] = useState(() => new Date());
  useEffect(() => {
    const id = window.setInterval(() => setNow(new Date()), 1000);
    return () => window.clearInterval(id);
  }, []);
  return (
    <div className={`${styles.clock} ${className ?? ""}`} title="Lagos, Nigeria time (WAT)" aria-label={`Lagos time: ${dateFmt.format(now)} ${timeFmt.format(now)}`}>
      <Clock size={14} />
      <span className={styles.date}>{dateFmt.format(now)}</span>
      <span className={styles.time}>{timeFmt.format(now)}</span>
    </div>
  );
};
