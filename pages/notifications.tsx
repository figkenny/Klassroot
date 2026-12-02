import { Helmet } from "react-helmet";
import { useState } from "react";
import { useNavigate } from "react-router-dom";
import { useInfiniteQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import { AppHeader } from "../components/AppHeader";
import { Button } from "../components/Button";
import { Skeleton } from "../components/Skeleton";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "../components/Dialog";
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

  // the alert turns "read" on screen straight away (list + the bell's number), then the server confirms
  const markLocally = (id: number | "all", wasUnread: number) => {
    const fix = (d: any) =>
      d && d.pages
        ? { ...d, pages: d.pages.map((p: any, i: number) => ({ ...p, items: p.items.map((x: NotificationItem) => (id === "all" || x.id === id ? { ...x, read: true } : x)), unread: i === 0 ? Math.max(0, id === "all" ? 0 : p.unread - wasUnread) : p.unread })) }
        : d && d.items
          ? { ...d, items: d.items.map((x: NotificationItem) => (id === "all" || x.id === id ? { ...x, read: true } : x)), unread: Math.max(0, id === "all" ? 0 : d.unread - wasUnread) }
          : d;
    qc.setQueryData(["notifications", "all"], fix);
    qc.setQueryData(["notifications", "first"], fix);
  };
  const markRead = useMutation({
    mutationFn: postNotificationsRead,
    onMutate: (v: { id?: number; all?: boolean }) => (v.all ? markLocally("all", 0) : undefined),
    onSettled: refreshAll,
  });
  const [selected, setSelected] = useState<NotificationItem | null>(null);

  const items: NotificationItem[] = list.data?.pages.flatMap((p) => p.items) ?? [];
  const unread = list.data?.pages[0]?.unread ?? 0;

  // tapping an alert shows the whole message; "Go to page" is a separate button
  const open = (n: NotificationItem) => {
    setSelected({ ...n, read: true });
    if (!n.read) {
      markLocally(n.id, 1);
      markRead.mutate({ id: n.id });
    }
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
                  {n.body && <span className={`${styles.body} ${styles.clamp}`}>{n.body}</span>}
                  <span className={styles.time}>{formatChatTime(n.createdAt)}</span>
                </span>
              </button>
            </li>
          ))}
        </ul>
      )}

      <Dialog open={!!selected} onOpenChange={(o) => !o && setSelected(null)}>
        <DialogContent>
          {selected && (
            <>
              <DialogHeader>
                <DialogTitle>{selected.title}</DialogTitle>
                <DialogDescription>{formatChatTime(selected.createdAt)}</DialogDescription>
              </DialogHeader>
              <p className={styles.fullBody}>{selected.body || "No more details for this alert."}</p>
              <div className={styles.actions}>
                {selected.link && (
                  <Button onClick={() => { const to = selected.link as string; setSelected(null); navigate(to); }}>Go to page</Button>
                )}
                <Button variant="outline" onClick={() => setSelected(null)}>Close</Button>
              </div>
            </>
          )}
        </DialogContent>
      </Dialog>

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