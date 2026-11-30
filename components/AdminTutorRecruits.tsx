import { useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { Badge } from "./Badge";
import { Button } from "./Button";
import { Skeleton } from "./Skeleton";
import { getAdminTutorRecruits } from "../endpoints/admin/tutor_recruits_GET.schema";
import styles from "../pages/support.module.css";

const STAGE_LABEL: Record<string, string> = {
  none: "Signed up · has not applied",
  pending: "Applied · waiting for review",
  rejected: "Application rejected",
  training: "Approved · taking the free course",
  fee: "Course passed · fee not paid",
  active: "Certified tutor",
};

const STAGE_VARIANT: Record<string, "secondary" | "warning" | "destructive" | "success"> = {
  none: "secondary",
  pending: "warning",
  rejected: "destructive",
  training: "warning",
  fee: "warning",
  active: "success",
};

const naira = (kobo: number) => `₦${(kobo / 100).toLocaleString()}`;

export const AdminTutorRecruits = () => {
  const [filter, setFilter] = useState<"applied" | "all">("applied");
  const q = useQuery({ queryKey: ["admin", "tutor-recruits", filter], queryFn: () => getAdminTutorRecruits(filter) });

  if (q.error && !q.data) return <p className={styles.muted}>{(q.error as Error).message}</p>;
  if (!q.data) return <Skeleton style={{ height: 120 }} />;
  const { counts, rows } = q.data;

  return (
    <div>
      <p className={styles.muted}>
        {counts.signedUp} signed up through invite links · {counts.applied} applied · {counts.assistantApproved} approved by the Tutor Assistant ·{" "}
        {counts.training} in the course · {counts.feeDue} owe the fee · {counts.active} certified · {counts.rejected} rejected
      </p>
      <div className={styles.seg}>
        <Button size="sm" variant={filter === "applied" ? "primary" : "outline"} onClick={() => setFilter("applied")}>Applied as tutor</Button>
        <Button size="sm" variant={filter === "all" ? "primary" : "outline"} onClick={() => setFilter("all")}>Everyone invited</Button>
      </div>
      {rows.length === 0 ? (
        <p className={styles.muted}>No one here yet.</p>
      ) : (
        <ul className={styles.list}>
          {rows.map((r) => (
            <li key={r.userId} className={styles.ticket}>
              <div className={styles.top}>
                <strong>{r.name}</strong>
                <Badge variant={STAGE_VARIANT[r.stage] ?? "secondary"}>{STAGE_LABEL[r.stage] ?? r.stage}</Badge>
              </div>
              <span className={styles.muted}>{r.email} · joined {new Date(r.joinedAt).toLocaleDateString()}</span>
              <p className={styles.muted}>Invited by <strong>{r.recruiterName}</strong> ({r.recruiterEmail})</p>
              {r.assistant === "approved" && (
                <p className={styles.muted}><strong>Tutor Assistant:</strong> approved this application{r.assistantNote ? `. ${r.assistantNote}` : ""}</p>
              )}
              {r.assistant === "passed_to_admin" && (
                <p className={styles.muted}><strong>Tutor Assistant:</strong> passed this to admin for a decision{r.assistantNote ? `. ${r.assistantNote}` : ""}</p>
              )}
              {r.assistant === "waiting" && <p className={styles.muted}>Applied {r.appliedAt ? new Date(r.appliedAt).toLocaleDateString() : ""}. The Tutor Assistant has not reviewed it yet.</p>}
              {r.trainingPassedAt && <p className={styles.muted}>Course passed {new Date(r.trainingPassedAt).toLocaleDateString()}</p>}
              {r.feePaidAt && <p className={styles.muted}>Fee paid {new Date(r.feePaidAt).toLocaleDateString()}</p>}
              {r.commissionKobo > 0 && <p className={styles.muted}>Commission paid to the inviter so far: {naira(r.commissionKobo)}</p>}
            </li>
          ))}
        </ul>
      )}
    </div>
  );
};
