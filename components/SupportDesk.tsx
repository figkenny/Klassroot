import { useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { Badge } from "./Badge";
import { Button } from "./Button";
import { Skeleton } from "./Skeleton";
import { TicketThread } from "./TicketThread";
import { formatChatTime } from "../helpers/formatChatTime";
import { ticketStatusLabel, ticketStatusVariant } from "../helpers/ticketStatus";
import { getDesk } from "../endpoints/support/desk_GET.schema";
import styles from "./SupportDesk.module.css";

type View = "unassigned" | "mine" | "open" | "resolved";

// The customer support desk: the complaints a representative can work on (admins see all of them).
export const SupportDesk = () => {
  const [view, setView] = useState<View>("open");
  const [openId, setOpenId] = useState<number | null>(null);
  const q = useQuery({ queryKey: ["support", "desk", view], queryFn: () => getDesk(view) });

  if (openId !== null) return <TicketThread ticketId={openId} onBack={() => setOpenId(null)} />;

  const c = q.data?.counts;
  const tab = (v: View, label: string, n?: number) => (
    <Button size="sm" variant={view === v ? "primary" : "outline"} onClick={() => setView(v)}>
      {label}{n !== undefined ? ` (${n})` : ""}
    </Button>
  );

  return (
    <div className={styles.wrap}>
      <div className={styles.seg}>
        {tab("open", q.data?.isAdmin ? "All open" : "Open", c?.open)}
        {tab("unassigned", "Unassigned", c?.unassigned)}
        {tab("mine", "Mine", c?.mine)}
        {tab("resolved", "Resolved")}
      </div>

      {!q.data ? (
        <Skeleton style={{ height: 140 }} />
      ) : q.data.items.length === 0 ? (
        <p className={styles.muted}>Nothing here right now.</p>
      ) : (
        <ul className={styles.list}>
          {q.data.items.map((t) => (
            <li key={t.id}>
              <button className={styles.item} onClick={() => setOpenId(t.id)}>
                <span className={styles.top}>
                  <strong>#{t.id} · {t.subject}</strong>
                  <Badge variant={ticketStatusVariant(t.status)}>{ticketStatusLabel(t.status)}</Badge>
                </span>
                <span className={styles.muted}>
                  {t.userName} · {t.kind === "dispute" ? "Dispute" : "Complaint"} · {t.category.replace(/_/g, " ")} ·{" "}
                  {t.assignedToName ? `with ${t.assignedToName}` : "unassigned"} · updated {formatChatTime(t.updatedAt)}
                </span>
              </button>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
};