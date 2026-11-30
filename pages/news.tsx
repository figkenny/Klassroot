import { Helmet } from "react-helmet";
import { useInfiniteQuery } from "@tanstack/react-query";
import { useNavigate } from "react-router-dom";
import { AppHeader } from "../components/AppHeader";
import { BackLink } from "../components/BackLink";
import { Button } from "../components/Button";
import { NewsCard } from "../components/NewsCard";
import { Skeleton } from "../components/Skeleton";
import { getNews } from "../endpoints/news/list_GET.schema";
import cardStyles from "../components/News.module.css";
import styles from "./news.module.css";

export default function NewsPage() {
  const navigate = useNavigate();
  const list = useInfiniteQuery({
    queryKey: ["news", "all"],
    queryFn: ({ pageParam }) => getNews({ before: pageParam }),
    initialPageParam: undefined as number | undefined,
    getNextPageParam: (last) => (last.hasMore && last.items.length > 0 ? last.items[last.items.length - 1].id : undefined),
  });
  const items = list.data?.pages.flatMap((p) => p.items) ?? [];

  return (
    <div className={styles.page}>
      <Helmet>
        <title>News and updates | Klassroot</title>
      </Helmet>
      <AppHeader />
      <div className={styles.back}>
        <BackLink onClick={() => navigate("/dashboard")} tone="brand">Home</BackLink>
      </div>
      <h1 className={styles.heading}>News and updates</h1>
      {list.error && !list.data ? (
        <p className={styles.muted}>Something went wrong. Please try again.</p>
      ) : !list.data ? (
        <Skeleton style={{ height: 200 }} />
      ) : items.length === 0 ? (
        <p className={styles.muted}>No news yet. Announcements from Klassroot will appear here.</p>
      ) : (
        <ul className={cardStyles.list}>
          {items.map((n) => (
            <li key={n.id}>
              <NewsCard title={n.title} body={n.body} category={n.category} pinned={n.pinned} date={n.publishedAt} imageUrl={n.imageUrl} videoUrl={n.videoUrl} />
            </li>
          ))}
        </ul>
      )}
      {list.hasNextPage && (
        <div className={styles.more}>
          <Button variant="outline" disabled={list.isFetchingNextPage} onClick={() => list.fetchNextPage()}>Load more</Button>
        </div>
      )}
    </div>
  );
}
