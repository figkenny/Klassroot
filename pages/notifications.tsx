import { Helmet } from "react-helmet";
import { useNavigate } from "react-router-dom";
import { useInfiniteQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import { AppHeader } from "../components/AppHeader";
import { Button } from "../components/Button";
import { Skeleton } from "../components/Skeleton";
import { formatChatTime } from "../helpers/formatChatTime";
import { getNotifications, type NotificationItem } from "../endpoints/notifications/list_GET.schema";
import { postNotificationsRead } from "../endpoints/notifications/read_POST.schema";
import styles from "./notifications.module.css";

export default function NotificationsPage() {
  const qc = useQueryClient();
  const navigate = useNavigate();

  const list = useInfiniteQuery({
    queryKey: ["notifications", "all"],
    queryFn: ({ pageParam }) => getNotifications(pageParam),
    initialPageParam: undefined as number | undefined,
    getNextPageParam: (last) =>
      last.hasMore && last.items.length > 0 ? last.items[last.items.length - 1].id : undefined,
  });

  const refreshAll = () => qc.invalidateQueries({ queryKey: ["notifications"] });

  const markRead = useMutation({
    mutationFn: postNotificationsRead,
    onSuccess: refreshAll,
  });

  const items: NotificationItem[] = list.data?.pages.flatMap((p) => p.items) ?? [];
  const unread = list.data?.pages[0]?.unread ?? 0;

  const open = (n: NotificationItem) => {
    if (!n.read) markRead.mutate({ id: n.id });
    if (n.link) navigate(n.link);
  };

  return (
    <div className={styles.page}>
      <Helmet>
        <title>Notifications | Klassroot</title>
      </Helmet>
      <AppHeader />
      <div className={styles.head}>
        <h1 className={styles.heading}>Notifications</h1>
        <Button
          variant="outline"
          size="sm"
          disabled={unread === 0 || markRead.isPending}
          onClick={() => markRead.mutate({ all: true })}
        >
          Mark all as read
        </Button>
      </div>

      {list.error && !list.data ? (
        <p className={styles.muted}>Something went wrong. Please try again.</p>
      ) : !list.data ? (
        <Skeleton style={{ height: 200 }} />
      ) : items.length === 0 ? (
        <p className={styles.muted}>You're all caught up. New alerts about tasks, payments and messages will show here.</p>
      ) : (
        <ul className={styles.list}>
          {items.map((n) => (
            <li key={n.id}>
              <button className={`${styles.item} ${n.read ? styles.read : styles.unread}`} onClick={() => open(n)}>
                <span className={styles.dot} />
                <span className={styles.text}>
                  <span className={styles.title}>{n.title}</span>
                  {n.body && <span className={styles.body}>{n.body}</span>}
                  <span className={styles.time}>{formatChatTime(n.createdAt)}</span>
                </span>
              </button>
            </li>
          ))}
        </ul>
      )}

      {list.hasNextPage && (
        <div className={styles.more}>
          <Button variant="outline" disabled={list.isFetchingNextPage} onClick={() => list.fetchNextPage()}>
            Load more
          </Button>
        </div>
      )}
    </div>
  );
}