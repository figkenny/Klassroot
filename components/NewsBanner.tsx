import { useState } from "react";
import { Link } from "react-router-dom";
import { useQuery } from "@tanstack/react-query";
import { Megaphone, X } from "lucide-react";
import { Button } from "./Button";
import { getNews } from "../endpoints/news/list_GET.schema";
import styles from "./News.module.css";

const KEY = "klassroot_news_dismissed";
const read = (): number => {
  try {
    return Number(localStorage.getItem(KEY)) || 0;
  } catch {
    return 0;
  }
};

// The newest announcement, shown at the top of the member dashboard until the member closes it (remembered on this device).
export const NewsBanner = () => {
  const [dismissed, setDismissed] = useState(read);
  const q = useQuery({ queryKey: ["news", "latest"], queryFn: () => getNews({ limit: 1 }), staleTime: 5 * 60 * 1000 });
  const latest = q.data?.items[0];
  if (!latest || latest.id <= dismissed) return null;
  return (
    <div className={styles.banner} role="status">
      <Megaphone size={18} />
      <div className={styles.bannerText}>
        <span className={styles.bannerTitle}>{latest.title}</span>
        <span className={styles.bannerBody}>{latest.body}</span>
        <div>
          <Button asChild size="sm" variant="outline"><Link to="/news">Read more</Link></Button>
        </div>
      </div>
      <Button
        size="icon-md"
        variant="ghost"
        aria-label="Close announcement"
        onClick={() => {
          try {
            localStorage.setItem(KEY, String(latest.id));
          } catch {
            // not remembered, but still closed for now
          }
          setDismissed(latest.id);
        }}
      >
        <X size={16} />
      </Button>
    </div>
  );
};
