import { useQuery } from "@tanstack/react-query";
import { Badge } from "./Badge";
import { Panel } from "./Panel";
import { Skeleton } from "./Skeleton";
import { formatNaira } from "../helpers/formatNaira";
import { getMyInviteEarnings } from "../endpoints/invite/mine_GET.schema";
import styles from "./InviteShare.module.css";

const kindLabel = { class: "Class", course: "Course", quiz: "Quiz" } as const;

// What the member has earned from people they invited to a class, course or quiz competition.
export const InviteEarnings = () => {
  const q = useQuery({ queryKey: ["invite", "mine"], queryFn: getMyInviteEarnings, staleTime: 30_000 });
  if (!q.data) return <Skeleton style={{ height: 80 }} />;
  const d = q.data;
  return (
    <Panel title="Invite earnings">
      <p className={styles.muted}>
        {d.bps > 0
          ? `Invite people to a class, course or quiz with the "Invite friends" button on it. You earn ${d.bps / 100}% of what each person pays to join.`
          : "Invite commissions are switched off right now."}
      </p>
      <p className={styles.muted}>
        <b>{formatNaira(d.totalKobo)}</b> earned from {d.count} {d.count === 1 ? "person" : "people"} you invited.
      </p>
      {d.items.map((r) => (
        <div key={r.id} style={{ display: "flex", justifyContent: "space-between", gap: 8, padding: "8px 0", borderBottom: "1px solid var(--border)" }}>
          <div style={{ minWidth: 0 }}>
            <div style={{ fontWeight: 700, overflowWrap: "anywhere" }}>{r.title}</div>
            <p className={styles.muted}>{kindLabel[r.kind]} · {r.inviteeName} paid {formatNaira(r.paidKobo)} · {new Date(r.createdAt).toLocaleDateString()}</p>
          </div>
          <div style={{ textAlign: "right", flexShrink: 0 }}>
            <div style={{ fontWeight: 800, color: r.status === "paid" ? "var(--success)" : "var(--muted-foreground)" }}>{r.status === "paid" ? "+" : ""}{formatNaira(r.commissionKobo)}</div>
            {r.status === "reversed" && <Badge variant="outline">Taken back (refund)</Badge>}
          </div>
        </div>
      ))}
    </Panel>
  );
};