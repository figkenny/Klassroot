import { useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import { Badge } from "./Badge";
import { Button } from "./Button";
import { Skeleton } from "./Skeleton";
import { Textarea } from "./Textarea";
import { formatNaira } from "../helpers/formatNaira";
import { getAdminRefunds } from "../endpoints/admin/refunds_GET.schema";
import { postRefundDecide } from "../endpoints/admin/refund_decide_POST.schema";
import styles from "../pages/support.module.css";

export const AdminRefunds = () => {
  const qc = useQueryClient();
  const q = useQuery({ queryKey: ["admin", "refunds"], queryFn: getAdminRefunds });
  const [notes, setNotes] = useState<Record<number, string>>({});
  const decide = useMutation({
    mutationFn: postRefundDecide,
    onSuccess: (_r, v) => {
      toast.success(v.approve ? "Refund approved and paid out" : "Refund declined");
      qc.invalidateQueries({ queryKey: ["admin", "refunds"] });
    },
    onError: (e: Error) => toast.error(e.message),
  });

  if (!q.data) return <Skeleton style={{ height: 120 }} />;
  if (q.data.items.length === 0) return <p className={styles.muted}>No refund requests yet.</p>;
  return (
    <ul className={styles.list}>
      {q.data.items.map((r) => (
        <li key={r.id} className={styles.ticket}>
          <div className={styles.top}>
            <strong>{r.title}</strong>
            <Badge variant={r.status === "pending" ? "warning" : r.status === "approved" ? "success" : "destructive"}>{r.status}</Badge>
          </div>
          <span className={styles.muted}>
            {r.kind === "class" ? "Class" : "Course"} · {r.studentName} · {formatNaira(r.amountKobo)} · {new Date(r.createdAt).toLocaleDateString()}
          </span>
          <p className={styles.muted}><strong>Reason:</strong> {r.reason}</p>
          {r.status === "pending" ? (
            <>
              <Textarea rows={2} placeholder="Note to the student (required if you decline)" value={notes[r.id] ?? ""} onChange={(e) => setNotes((n) => ({ ...n, [r.id]: e.target.value }))} />
              <div className={styles.seg}>
                <Button size="sm" disabled={decide.isPending} onClick={() => decide.mutate({ id: r.id, approve: true, note: notes[r.id] ?? "" })}>Approve and refund</Button>
                <Button size="sm" variant="destructive" disabled={decide.isPending} onClick={() => decide.mutate({ id: r.id, approve: false, note: notes[r.id] ?? "" })}>Decline</Button>
              </div>
            </>
          ) : (
            r.adminNote && <div className={styles.reply}><strong>Note:</strong> {r.adminNote}</div>
          )}
        </li>
      ))}
    </ul>
  );
};