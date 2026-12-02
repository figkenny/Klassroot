import type { ReactNode } from "react";
import type { LucideIcon } from "lucide-react";
import styles from "./Panel.module.css";

type Tone = "brand" | "gold" | "green";

// A card with a bold title. Pass an icon to show a coloured badge beside the title, and a description for a short line under it.
export const Panel = ({
  title,
  icon: Icon,
  tone = "brand",
  description,
  children,
  className,
}: {
  title?: string;
  icon?: LucideIcon;
  tone?: Tone;
  description?: ReactNode;
  children: ReactNode;
  className?: string;
}) => (
  <section className={`${styles.panel} ${Icon ? styles.withIcon : ""} ${className || ""}`}>
    {title && (
      <header className={styles.head}>
        {Icon && (
          <span className={`${styles.badge} ${styles[tone]}`} aria-hidden="true">
            <Icon size={20} strokeWidth={2.5} />
          </span>
        )}
        <div className={styles.headText}>
          <h2 className={styles.title}>{title}</h2>
          {description && <p className={styles.description}>{description}</p>}
        </div>
      </header>
    )}
    {children}
  </section>
);
