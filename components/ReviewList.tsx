import { useState } from "react";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import { Badge } from "./Badge";
import { Button } from "./Button";
import { Skeleton } from "./Skeleton";
import { RatingDialog } from "./RatingDialog";
import { usePendingReviews } from "../helpers/usePendingReviews";
import { postReviewDecision } from "../endpoints/review/decide_POST.schema";
import { formatNaira } from "../helpers/formatNaira";
import { taskLabels } from "../helpers/taskLabels";
import styles from "./ReviewList.module.css";

export const ReviewList = ({ className }: { className?: string }) => {
  const qc = useQueryClient();
  const { data, isFetching, error } = usePendingReviews();
  const [rate, setRate] = useState<{ id: number; name: string } | null>(null);

  const decide = useMutation({
    mutationFn: postReviewDecision,
    onSuccess: (_r, vars) => {
      toast.success(vars.approve ? "Approved. Worker has been paid." : "Rejected.");
      if (vars.approve) {
        const row = data?.find((x) => x.id === vars.submissionId);
        if (row) setRate({ id: row.id, name: row.workerName });
      }
      qc.invalidateQueries({ queryKey: ["review"] });
      qc.invalidateQueries({ queryKey: ["employer"] });
      qc.invalidateQueries({ queryKey: ["admin"] });
    },
    onError: (e: Error) => toast.error(e.message),
  });

  const dialog = <RatingDialog submissionId={rate?.id ?? null} partyName={rate?.name ?? ""} onClose={() => setRate(null)} />;

  if (error && !data) return <p className={styles.muted}>{(error as Error).message}</p>;
  if (!data && isFetching) return <Skeleton style={{ height: 120 }} />;
  if (!data?.length) {
    return (
      <>
        <p className={styles.muted}>Nothing waiting for review.</p>
        {dialog}
      </>
    );
  }

  return (
    <>
    {dialog}
    <ul className={`${styles.list} ${className || ""}`}>
      {data.map((r) => (
        <li key={r.id} className={styles.item}>
          <div className={styles.top}>
            <div>
              <div className={styles.strong}>{r.taskTitle}</div>
              <div className={styles.muted}>
                {taskLabels.platform[r.platform]} · {taskLabels.action[r.action]} · by {r.workerName}
              </div>
            </div>
            <Badge variant="warning">{formatNaira(r.workerKobo)}</Badge>
          </div>
          <p className={styles.proof}>{r.proofText}</p>
          {r.proofImageUrl && (
            <a href={r.proofImageUrl} target="_blank" rel="noreferrer">
              <img src={r.proofImageUrl} alt="Worker's screenshot" className={styles.shot} loading="lazy" />
            </a>
          )}
          <div className={styles.links}>
            {r.proofUrl && <a href={r.proofUrl} target="_blank" rel="noreferrer">Proof link</a>}
            <a href={r.targetUrl} target="_blank" rel="noreferrer">Task link</a>
          </div>
          <div className={styles.actions}>
            <Button
              size="sm"
              disabled={decide.isPending}
              onClick={() => decide.mutate({ submissionId: r.id, approve: true })}
            >
              Approve
            </Button>
            <Button
              size="sm"
              variant="destructive"
              disabled={decide.isPending}
              onClick={() => decide.mutate({ submissionId: r.id, approve: false })}
            >
              Reject
            </Button>
          </div>
        </li>
      ))}
    </ul>
    </>
  );
};