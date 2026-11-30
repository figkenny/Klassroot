import { useRef, useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Check, Download, FileUp, Hand, RotateCcw, ShieldAlert } from "lucide-react";
import { toast } from "sonner";
import { BackLink } from "./BackLink";
import { Badge } from "./Badge";
import { Button } from "./Button";
import { Input } from "./Input";
import { Skeleton } from "./Skeleton";
import { Textarea } from "./Textarea";
import { formatNaira } from "../helpers/formatNaira";
import { MAX_JOB_FILE_BYTES, formatHours, jobFileTypeOf, splitJobPrice } from "../helpers/jobRules";
import { getJob } from "../endpoints/jobs/detail_GET.schema";
import { postJobAct, type InputType as ActInput } from "../endpoints/jobs/act_POST.schema";
import { postJobBid } from "../endpoints/jobs/bid_POST.schema";
import { postJobUpload } from "../endpoints/jobs/upload_POST.schema";
import { getJobDownload } from "../endpoints/jobs/download_GET.schema";
import styles from "./Jobs.module.css";

const STEPS = ["Open", "Worker chosen", "Delivered", "Paid"];
const stepIndex = (s: string) => (s === "open" ? 0 : s === "assigned" ? 1 : s === "submitted" || s === "disputed" ? 2 : s === "paid" ? 3 : -1);
const STATUS_LABEL: Record<string, string> = {
  open: "Open", assigned: "In progress", submitted: "Delivered", paid: "Paid", disputed: "In dispute", refunded: "Refunded", cancelled: "Cancelled",
};
const when = (d: string) => new Date(d).toLocaleString([], { day: "numeric", month: "short", hour: "numeric", minute: "2-digit" });
const size = (b: number) => (b > 1024 * 1024 ? `${(b / 1024 / 1024).toFixed(1)} MB` : `${Math.max(1, Math.round(b / 1024))} KB`);

export const JobDetail = ({ jobId, onBack }: { jobId: number; onBack: () => void }) => {
  const qc = useQueryClient();
  const fileRef = useRef<HTMLInputElement>(null);
  const [hours, setHours] = useState("");
  const [msg, setMsg] = useState("");
  const [note, setNote] = useState("");
  const [reason, setReason] = useState("");
  const [changes, setChanges] = useState("");
  const [uploading, setUploading] = useState(false);
  const [panel, setPanel] = useState<"" | "changes" | "dispute">("");

  const q = useQuery({ queryKey: ["jobs", "detail", jobId], queryFn: () => getJob(jobId), staleTime: 0 });
  const refresh = () => {
    qc.invalidateQueries({ queryKey: ["jobs"] });
    qc.invalidateQueries({ queryKey: ["me"] });
  };

  const act = useMutation({
    mutationFn: (v: ActInput) => postJobAct(v),
    onSuccess: (_r, v) => {
      refresh();
      setPanel("");
      const done: Record<string, string> = {
        accept: "Worker chosen. The payment is now held safely.",
        cancel: "Job cancelled.",
        submit: "Delivered. The poster has been told.",
        approve: "Paid. You can download the file now.",
        revision: "Sent. The worker will update the file.",
        dispute: "Dispute opened. Klassroot will decide.",
        refund: "Your money is back in your balance.",
      };
      toast.success(done[v.action] ?? "Done");
      if (v.action === "cancel") onBack();
    },
    onError: (e: Error) => toast.error(e.message),
  });
  const bid = useMutation({
    mutationFn: postJobBid,
    onSuccess: () => {
      refresh();
      toast.success("Your offer was sent.");
    },
    onError: (e: Error) => toast.error(e.message),
  });

  const download = async () => {
    try {
      const r = await getJobDownload(jobId);
      const a = document.createElement("a");
      a.href = r.url;
      a.download = r.fileName;
      a.rel = "noopener";
      document.body.appendChild(a);
      a.click();
      a.remove();
    } catch (e) {
      toast.error(e instanceof Error ? e.message : "Could not download the file");
    }
  };

  const deliver = async (file: File) => {
    const type = jobFileTypeOf(file.name);
    if (!type) return toast.error("Upload a Word, PDF, Excel, PowerPoint, CSV, text or ZIP file.");
    if (file.size > MAX_JOB_FILE_BYTES) return toast.error("The file must be 20 MB or smaller.");
    setUploading(true);
    try {
      const slot = await postJobUpload({ jobId, fileType: type, sizeBytes: file.size });
      const put = await fetch(slot.presignedUrl, { method: "PUT", headers: slot.headers, body: file });
      if (!put.ok) throw new Error("The file couldn't be uploaded. Check your connection and try again.");
      await act.mutateAsync({ action: "submit", jobId, fileKey: slot.fileKey, fileName: file.name.slice(0, 150), note: note.trim() || undefined });
      setNote("");
    } catch (e) {
      toast.error(e instanceof Error ? e.message : "Could not deliver the file");
    } finally {
      setUploading(false);
    }
  };

  if (!q.data) {
    return (
      <div className={styles.wrap}>
        <BackLink onClick={onBack} tone="gold">Back to jobs</BackLink>
        {q.error ? <div className={styles.alert}>{(q.error as Error).message}</div> : <Skeleton style={{ height: 220 }} />}
      </div>
    );
  }
  const j = q.data;
  const si = stepIndex(j.status);
  // a worker is only sent their own bid, so the first one is theirs
  const myBid = j.isPoster || j.isAdmin ? undefined : j.bids[0];
  const busy = act.isPending || uploading;

  return (
    <div className={styles.wrap}>
      <BackLink onClick={onBack} tone="gold">Back to jobs</BackLink>

      <div className={styles.card}>
        <div className={styles.row}>
          <Badge variant="secondary">{j.category}</Badge>
          <Badge variant={j.status === "paid" ? "success" : j.status === "disputed" ? "destructive" : "outline"}>{STATUS_LABEL[j.status] ?? j.status}</Badge>
          <span className={styles.spacer} />
          <span className={styles.price}>{formatNaira(j.priceKobo)}</span>
        </div>
        <h3 className={styles.title}>{j.title}</h3>
        <span className={styles.muted}>
          Posted by {j.posterName} · {when(j.createdAt)}
          {j.neededBy ? ` · needed by ${when(j.neededBy)}` : ""}
        </span>
        {si >= 0 && (
          <div className={styles.steps}>
            {STEPS.map((s, i) => (
              <span key={s} className={`${styles.step} ${i <= si ? styles.stepOn : ""}`}>{s}</span>
            ))}
          </div>
        )}
        <div className={styles.desc}>{j.description}</div>
        {j.workerName && (j.isPoster || j.isWorker || j.isAdmin) && (
          <span className={styles.muted}>
            Worker: <b>{j.workerName}</b>
            {j.agreedHours ? ` · agreed time ${formatHours(j.agreedHours)}` : ""}
            {j.dueAt && j.status === "assigned" ? ` · due ${when(j.dueAt)}` : ""}
          </span>
        )}
      </div>

      {/* ---------- open: the poster compares offers ---------- */}
      {j.status === "open" && j.isPoster && (
        <div className={styles.card}>
          <strong>Offers ({j.bids.length})</strong>
          {j.bids.length === 0 && <span className={styles.muted}>No offers yet. You will be notified when someone can do it.</span>}
          {j.bids.map((b) => (
            <div key={b.id} className={styles.bid}>
              <div className={styles.row}>
                <b>{b.workerName}</b>
                <Badge variant="outline">{formatHours(b.hours)}</Badge>
                <span className={styles.spacer} />
                <Button
                  size="sm"
                  disabled={busy}
                  onClick={() => window.confirm(`Choose ${b.workerName}? ${formatNaira(j.priceKobo)} will be held by Klassroot until you approve the finished work.`) && act.mutate({ action: "accept", jobId, bidId: b.id })}
                >
                  <Check size={14} /> Choose
                </Button>
              </div>
              {b.message && <span className={styles.desc}>{b.message}</span>}
            </div>
          ))}
          <div>
            <Button size="sm" variant="ghost" disabled={busy} onClick={() => window.confirm("Cancel this job?") && act.mutate({ action: "cancel", jobId })}>Cancel the job</Button>
          </div>
        </div>
      )}

      {/* ---------- open: a worker sends an offer ---------- */}
      {j.status === "open" && !j.isPoster && !j.isAdmin && (
        <div className={`${styles.card} ${styles.form}`}>
          <strong>{myBid ? "Your offer (you can change it)" : "I can do this"}</strong>
          {myBid && <span className={styles.muted}>You offered {formatHours(myBid.hours)}. Send again to change it.</span>}
          <div className={styles.row}>
            <div className={styles.grow}>
              <div className={styles.label}>How many hours do you need?</div>
              <Input type="number" inputMode="numeric" placeholder="e.g. 6 (24 = one day)" value={hours} onChange={(e) => setHours(e.target.value)} />
            </div>
          </div>
          <Textarea rows={3} maxLength={600} placeholder="Tell the poster why you are right for this job (optional)" value={msg} onChange={(e) => setMsg(e.target.value)} />
          <div className={styles.notice}>You will receive {formatNaira(splitJobPrice(j.priceKobo).workerKobo)} after Klassroot&apos;s fee. The poster&apos;s money is held before you start, so you are guaranteed to be paid for approved work.</div>
          <div>
            <Button disabled={bid.isPending} onClick={() => bid.mutate({ jobId, hours: Math.round(Number(hours)), message: msg })}>
              <Hand size={14} /> {bid.isPending ? "Sending…" : myBid ? "Update my offer" : "Send my offer"}
            </Button>
          </div>
        </div>
      )}

      {/* ---------- money summary ---------- */}
      {j.workerId && (j.isPoster || j.isWorker) && j.status !== "refunded" && (
        <div className={styles.money}>
          <div className={styles.moneyBox}><span className={styles.muted}>Held / paid</span><b>{formatNaira(j.priceKobo)}</b></div>
          <div className={styles.moneyBox}><span className={styles.muted}>Worker receives</span><b>{formatNaira(j.workerKobo)}</b></div>
          <div className={styles.moneyBox}><span className={styles.muted}>Klassroot fee</span><b>{formatNaira(j.feeKobo)}</b></div>
        </div>
      )}

      {/* ---------- assigned: the worker delivers ---------- */}
      {j.status === "assigned" && j.isWorker && (
        <div className={`${styles.card} ${styles.form}`}>
          <strong>Deliver your work</strong>
          {j.revisionNote && <div className={styles.notice}>Changes requested ({j.revisions} of {j.maxRevisions}): {j.revisionNote}</div>}
          <span className={styles.muted}>Upload the finished file: Word, PDF, Excel, PowerPoint, CSV, text or ZIP, up to 20 MB. The poster can download it only after paying.</span>
          <Textarea rows={2} maxLength={600} placeholder="A short note for the poster (optional)" value={note} onChange={(e) => setNote(e.target.value)} />
          <input ref={fileRef} type="file" hidden accept=".docx,.doc,.pdf,.xlsx,.xls,.pptx,.csv,.txt,.zip" onChange={(e) => { const f = e.target.files?.[0]; e.target.value = ""; if (f) void deliver(f); }} />
          <div>
            <Button disabled={busy} onClick={() => fileRef.current?.click()}><FileUp size={14} /> {uploading ? "Uploading…" : "Upload and deliver"}</Button>
          </div>
        </div>
      )}
      {j.status === "assigned" && j.isPoster && (
        <div className={styles.card}>
          <strong>Waiting for the worker</strong>
          <span className={styles.muted}>{j.workerName} is working on it{j.dueAt ? ` and should deliver by ${when(j.dueAt)}` : ""}. Your money is held safely.</span>
          {j.revisionNote && <span className={styles.muted}>Your last change request: {j.revisionNote}</span>}
          {j.canRefundOverdue && (
            <div className={styles.alert}>
              The deadline has passed by more than a day.{" "}
              <Button size="sm" variant="destructive" disabled={busy} onClick={() => window.confirm("Take your money back and cancel this job?") && act.mutate({ action: "refund", jobId })}>
                <RotateCcw size={14} /> Take my money back
              </Button>
            </div>
          )}
        </div>
      )}

      {/* ---------- submitted: the poster reviews ---------- */}
      {j.status === "submitted" && (
        <div className={styles.card}>
          <strong>{j.isPoster ? "Your work has been delivered" : "Delivered, waiting for approval"}</strong>
          <span className={styles.muted}>
            File: {j.fileName} {j.fileSize ? `(${size(j.fileSize)})` : ""} · delivered {j.submittedAt ? when(j.submittedAt) : ""}
          </span>
          {j.submitNote && <span className={styles.desc}>Note from the worker: {j.submitNote}</span>}
          {j.isPoster && (
            <>
              <div className={styles.notice}>
                Approve to pay {j.workerName} and unlock the download. If you don&apos;t answer by {j.autoReleaseAt ? when(j.autoReleaseAt) : "3 days"}, the worker is paid automatically.
              </div>
              <div className={styles.row}>
                <Button disabled={busy} onClick={() => window.confirm(`Approve and pay ${formatNaira(j.priceKobo)}?`) && act.mutate({ action: "approve", jobId })}>
                  <Check size={14} /> Approve and pay
                </Button>
                {j.revisions < j.maxRevisions && (
                  <Button variant="outline" disabled={busy} onClick={() => setPanel(panel === "changes" ? "" : "changes")}>Ask for changes ({j.maxRevisions - j.revisions} left)</Button>
                )}
              </div>
              {panel === "changes" && (
                <div className={styles.form}>
                  <Textarea rows={3} maxLength={600} placeholder="What needs to change?" value={changes} onChange={(e) => setChanges(e.target.value)} />
                  <div><Button size="sm" disabled={busy} onClick={() => act.mutate({ action: "revision", jobId, note: changes })}>Send to the worker</Button></div>
                </div>
              )}
            </>
          )}
        </div>
      )}

      {/* ---------- paid: download ---------- */}
      {j.status === "paid" && (
        <div className={styles.card}>
          <strong>{j.isPoster ? "Paid. Your file is ready." : "Paid"}</strong>
          <span className={styles.muted}>{j.fileName}</span>
          {j.canDownload && (
            <div><Button onClick={download}><Download size={14} /> Download the work</Button></div>
          )}
          {j.isWorker && <span className={styles.muted}>Your earnings are in your wallet and can be withdrawn.</span>}
        </div>
      )}

      {/* ---------- disputed ---------- */}
      {j.status === "disputed" && (
        <div className={styles.card}>
          <strong>In dispute</strong>
          <span className={styles.alert}>{j.disputedByMe ? "You opened this dispute: " : "A dispute was opened: "}{j.disputeReason}</span>
          <span className={styles.muted}>Klassroot will read both sides and decide. The money stays held until then.</span>
          {j.canDownload && !j.isPoster && <div><Button size="sm" variant="outline" onClick={download}><Download size={14} /> Open the file</Button></div>}
        </div>
      )}
      {j.resolution && (
        <div className={styles.notice}>Klassroot&apos;s decision: {j.resolution}</div>
      )}

      {/* ---------- dispute button for both sides ---------- */}
      {(j.isPoster || j.isWorker) && (j.status === "assigned" || j.status === "submitted") && (
        <div className={styles.card}>
          <div className={styles.row}>
            <Button size="sm" variant="ghost" onClick={() => setPanel(panel === "dispute" ? "" : "dispute")}><ShieldAlert size={14} /> Something is wrong? Open a dispute</Button>
          </div>
          {panel === "dispute" && (
            <div className={styles.form}>
              <Textarea rows={3} maxLength={800} placeholder="Explain the problem clearly. Klassroot will decide who gets the money." value={reason} onChange={(e) => setReason(e.target.value)} />
              <div><Button size="sm" variant="destructive" disabled={busy} onClick={() => act.mutate({ action: "dispute", jobId, reason })}>Open the dispute</Button></div>
            </div>
          )}
        </div>
      )}

      {j.status === "refunded" && <div className={styles.notice}>This job was cancelled and the money returned to the poster.</div>}
      {j.status === "cancelled" && <div className={styles.notice}>This job was cancelled.</div>}
    </div>
  );
};
