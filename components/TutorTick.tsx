import { BadgeCheck } from "lucide-react";
import type { TutorBadge } from "../helpers/tutorRules";
import styles from "./TutorTick.module.css";

// A thick tick beside a tutor's name. Blue = approved by Klassroot, still finishing the free course or the platform fee.
// Green = platform fee paid, fully active and able to teach.
export const TutorTick = ({ badge, size = 20 }: { badge: TutorBadge | undefined; size?: number }) => {
  if (!badge) return null;
  const label = badge === "green" ? "Klassroot tutor: platform fee paid, fully active" : "Approved tutor: pay the platform fee to become fully active";
  return (
    <span className={`${styles.tick} ${badge === "green" ? styles.green : styles.blue}`} title={label} role="img" aria-label={label}>
      <BadgeCheck size={size} strokeWidth={3} />
    </span>
  );
};
