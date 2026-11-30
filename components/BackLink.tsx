import type { ReactNode } from "react";
import { ArrowLeft } from "lucide-react";
import styles from "./BackLink.module.css";

type Tone = "brand" | "gold" | "green";

// A bold, coloured "go back" pill with a round arrow badge, so the way out of a screen is easy to spot.
// brand (blue) = back to a list, gold = back out of a lesson/detail, green = back to a course/class.
export const BackLink = ({ onClick, children, tone = "brand" }: { onClick: () => void; children: ReactNode; tone?: Tone }) => (
  <button type="button" className={`${styles.back} ${tone === "gold" ? styles.gold : tone === "green" ? styles.green : ""}`} onClick={onClick}>
    <span className={styles.icon} aria-hidden><ArrowLeft size={18} strokeWidth={3} /></span>
    <span>{children}</span>
  </button>
);
