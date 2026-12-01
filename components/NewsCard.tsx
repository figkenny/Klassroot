import { Pin } from "lucide-react";
import { Badge } from "./Badge";
import { NEWS_LABEL, type NewsCategory } from "../helpers/newsRules";
import styles from "./News.module.css";

const VARIANT: Record<NewsCategory, "secondary" | "success" | "warning" | "outline"> = {
  update: "secondary",
  news: "outline",
  offer: "success",
  maintenance: "warning",
};

// One announcement, as members and the admin preview see it.
export const NewsCard = ({
  title,
  body,
  category,
  pinned,
  date,
  imageUrl,
  videoUrl,
  children,
}: {
  title: string;
  body: string;
  category: NewsCategory;
  pinned: boolean;
  date: string;
  imageUrl?: string | null;
  videoUrl?: string | null;
  children?: React.ReactNode;
}) => (
  <article className={`${styles.card} ${pinned ? styles.pinned : ""}`}>
    <div className={styles.meta}>
      <Badge variant={VARIANT[category]}>{NEWS_LABEL[category]}</Badge>
      {pinned && (
        <span className={styles.pin}>
          <Pin size={12} /> Pinned
        </span>
      )}
      <span className={styles.date}>{new Date(date).toLocaleDateString([], { day: "numeric", month: "short", year: "numeric" })}</span>
    </div>
    <h3 className={styles.title}>{title}</h3>
    {videoUrl ? (
      <video className={styles.image} src={videoUrl} poster={imageUrl || undefined} controls playsInline preload="metadata" />
    ) : (
      imageUrl && <img className={styles.image} src={imageUrl} alt={title} loading="lazy" />
    )}
    <p className={styles.body}>{body}</p>
    {children}
  </article>
);
