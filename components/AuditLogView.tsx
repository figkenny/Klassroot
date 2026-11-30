import { useQuery } from "@tanstack/react-query";
import { Skeleton } from "./Skeleton";
import { getAuditLog } from "../endpoints/admin/audit_GET.schema";
import styles from "./AuditLogView.module.css";

export const AuditLogView = () => {
  const q = useQuery({ queryKey: ["admin", "audit"], queryFn: getAuditLog });
  if (q.error && !q.data) return <p className={styles.muted}>{(q.error as Error).message}</p>;
  if (!q.data) return <Skeleton style={{ height: 160 }} />;
  if (q.data.items.length === 0) return <p className={styles.muted}>No admin actions have been recorded yet.</p>;
  return (
    <ul className={styles.list}>
      {q.data.items.map((a) => (
        <li key={a.id} className={styles.item}>
          <div className={styles.top}>
            <strong>{a.action}</strong>
            <span className={styles.muted}>{new Date(a.createdAt).toLocaleString()}</span>
          </div>
          <div className={styles.muted}>
            by {a.actorName ?? "unknown"}
            {a.targetType ? ` · ${a.targetType} #${a.targetId}` : ""}
          </div>
          {a.detail && <div className={styles.detail}>{a.detail}</div>}
        </li>
      ))}
    </ul>
  );
};