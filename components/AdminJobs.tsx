import { useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Briefcase, Download } from "lucide-react";
import { toast } from "sonner";
import { Badge } from "./Badge";
import { Button } from "./Button";
import { Panel } from "./Panel";
import { Skeleton } from "./Skeleton";
import { Textarea } from "./Textarea";
import { formatNaira } from "../helpers/formatNaira";
import { getAdminJobs } from "../endpoints/admin/jobs_GET.schema";
import { postJobResolve } from "../endpoints/admin/job_resolve_POST.schema";
import { getJobDownload } from "../endpoints/jobs/download_GET.schema";
import styles from "./Jobs.module.css";

const FILTERS = [["disputed", "Disputes"], ["active", "In progress"], ["all", "All jobs"]] as const;

// Admin: money held for jobs, disputes waiting for a decision, and every job on the marketplace.
export const AdminJobs = () => {
  const qc = useQueryClient();
  const [filter, setFilter] = useState<"disputed" | "active" | "all">("disputed");
  const [notes, setNotes] = useState<Record<number, string>>({});
  const q = useQuery({ queryKey: ["admin", "jobs", filter], queryFn: () => getAdminJobs(filter) });

  const resolve = useMutation({
    mutationFn: postJobResolve,
    onSuccess: () => {
      toast.success("Decision saved. Both people were told.");
      qc.invalidateQueries({ queryKey: ["admin"] });
    },
    onError: (e: Error) => toast.error(e.message),
  });

  const open = async (id: number) => {
    try {
      const r = await getJobDownload(id);
      window.open(r.url, "_blank", "noopener");
    } catch (e) {
      toast.error(e instanceof Error ? e.message : "Could not open the file");
    }
  };

  const d = q.data;
  return (
    <Panel title="Jobs marketplace" icon={Briefcase} tone="brand" description="Payments are held here until the poster approves. You decide disputes.">
      <div className={styles.wrap}>
        {d && (
          <div className={styles.money}>
            <div className={styles.moneyBox}><span className={styles.muted}>Held right now</span><b>{formatNaira(d.heldKobo)}</b></div>
            <div className={styles.moneyBox}><span className={styles.muted}>Disputes waiting</span><b>{d.disputedCount}</b></div>
            <div className={styles.moneyBox}><span className={styles.muted}>Fees earned</span><b>{formatNaira(d.paidFeeKobo)}</b></div>
          </div>
        )}
        <div className={styles.chips}>
          {FILTERS.map(([k, label]) => (
            <button key={k} type="button" className={`${styles.chip} ${filter === k ? styles.chipOn : ""}`} onClick={() => setFilter(k)}>{label}</button>
          ))}
        </div>
        {q.isLoading && <Skeleton style={{ height: 120 }} />}
        {q.error && <div className={styles.alert}>{(q.error as Error).message}</div>}
        {d && d.jobs.length === 0 && <span className={styles.muted}>Nothing here.</span>}
        {d?.jobs.map((j) => (
          <div key={j.id} className={styles.card}>
            <div className={styles.row}>
              <b className={styles.title}>{j.title}</b>
              <span className={styles.spacer} />
              <Badge variant={j.status === "disputed" ? "destructive" : j.status === "paid" ? "success" : "outline"}>{j.status}</Badge>
              <span className={styles.price}>{formatNaira(j.priceKobo)}</span>
            </div>
            <span className={styles.muted}>
              Poster: {j.posterName} ({j.posterEmail}){j.workerName ? ` · Worker: ${j.workerName} (${j.workerEmail})` : ""}
            </span>
            {j.submitNote && <span className={styles.desc}>Worker&apos;s note: {j.submitNote}</span>}
            {j.status === "disputed" && (
              <>
                <div className={styles.alert}>{j.disputedBy ?? "Someone"} says: {j.disputeReason}</div>
                {j.hasFile && <div><Button size="sm" variant="outline" onClick={() => open(j.id)}><Download size={14} /> Open the delivered file</Button></div>}
                <Textarea rows={2} maxLength={500} placeholder="Your reason (both people will read this)" value={notes[j.id] ?? ""} onChange={(e) => setNotes((n) => ({ ...n, [j.id]: e.target.value }))} />
                <div className={styles.row}>
                  <Button size="sm" disabled={resolve.isPending} onClick={() => window.confirm(`Pay the worker? ${formatNaira(j.priceKobo - j.feeKobo)} goes to the worker.`) && resolve.mutate({ jobId: j.id, decision: "release", note: notes[j.id] ?? "" })}>
                    Pay the worker
                  </Button>
                  <Button size="sm" variant="destructive" disabled={resolve.isPending} onClick={() => window.confirm(`Refund the poster ${formatNaira(j.priceKobo)}?`) && resolve.mutate({ jobId: j.id, decision: "refund", note: notes[j.id] ?? "" })}>
                    Refund the poster
                  </Button>
                </div>
              </>
            )}
          </div>
        ))}
      </div>
    </Panel>
  );
};
