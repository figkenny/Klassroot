import { BadgeCheck } from "lucide-react";
import styles from "./KlassrootBadge.module.css";

const LABEL = "Verified: published by Klassroot";

// The royal purple thick verified tick shown beside everything Klassroot itself publishes.
export const KlassrootBadge = ({ size = 18 }: { size?: number }) => (
  <span className={styles.badge} title={LABEL} role="img" aria-label={LABEL}>
    <BadgeCheck size={size} strokeWidth={3} />
  </span>
);

// ", by Klassroot" with the badge, used wherever a tutor/creator name would normally appear.
export const ByKlassroot = ({ size = 16 }: { size?: number }) => (
  <span className={styles.by}>
    by Klassroot
    <KlassrootBadge size={size} />
  </span>
);
