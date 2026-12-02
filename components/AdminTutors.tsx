import { useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { FileText } from "lucide-react";
import { toast } from "sonner";
import { Badge } from "./Badge";
import { Button } from "./Button";
import { Skeleton } from "./Skeleton";
import { Textarea } from "./Textarea";
import { Input } from "./Input";
import { postTutorGrant } from "../endpoints/admin/tutor_grant_POST.schema";
import { AccountControls, AccountStateBadge } from "./AccountControls";
import { TutorProgress, TutorStageBadge } from "./TutorProgress";
import { TutorFeeControl } from "./TutorFeeControl";
import { getAdminTutors, type TutorApplicationRow } from "../endpoints/admin/tutors_GET.schema";
import { postTutorDecide } from "../endpoints/admin/tutor_decide_POST.schema";
import styles from "../pages/support.module.css";

const FILTERS = [
  { value: "all", label: "All" },
  { value: "pending", label: "Waiting" },
  { value: "assistant", label: "Assistant approved" },
  { value: "training", label: "In course" },
  { value: "fee", label: "Fee due" },
  { value: "active", label: "Verified" },
  { value: "rejected", label: "Rejected" },
] as const;

export const AdminTutors = () => {
  const qc = useQueryClient();
  const q = useQuery({ queryKey: ["admin", "tutors"], queryFn: getAdminTutors });
  const [notes, setNotes] = useState<Record<number, string>>({});
  const [manage, setManage] = useState<number | null>(null);
  const [email, setEmail] = useState("");
  const [filter, setFilter] = useState<"all" | "pending" | "assistant" | "training" | "fee" | "active" | "rejected">("all");

  const decide = useMutation({
    mutationFn: postTutorDecide,
    onSuccess: (_r, vars) => {
      toast.success(vars.approve ? "Tutor approved" : "Application rejected");
      qc.invalidateQueries({ queryKey: ["admin", "tutors"] });
    },
    onError: (e: Error) => toast.error(e.message),
  });

  const grant = useMutation({
    mutationFn: postTutorGrant,
    onSuccess: (r, v) => {
      toast.success(v.action === "grant" ? `${r.name} is now a tutor` : `${r.name} is no longer a tutor`);
      setEmail("");
      qc.invalidateQueries({ queryKey: ["admin", "tutors"] });
    },
    onError: (e: Error) => toast.error(e.message),
  });

  const granter = (
    <div className={styles.ticket}>
      <strong>Make a member a tutor</strong>
      <p className={styles.muted}>
        Skips the application, the free course and the ₦5,000 fee. The member can open paid classes, publish courses and
        upload videos and PDFs straight away.
      </p>
      <div className={styles.seg}>
        <Input style={{ flex: 1, minWidth: 200 }} type="email" placeholder="Member's email address" value={email} onChange={(e) => setEmail(e.target.value)} />
        <Button disabled={grant.isPending || !email.trim()} onClick={() => grant.mutate({ email, action: "grant" })}>Make tutor</Button>
        <Button variant="outline" disabled={grant.isPending || !email.trim()} onClick={() => grant.mutate({ email, action: "remove" })}>Remove tutor</Button>
      </div>
    </div>
  );

  const count = (fn: (t: TutorApplicationRow) => boolean) => (q.data?.items ?? []).filter(fn).length;

  if (q.error && !q.data) return <p className={styles.muted}>{(q.error as Error).message}</p>;
  if (!q.data) return <Skeleton style={{ height: 120 }} />;
  if (q.data.items.length === 0) return <div>{granter}<p className={styles.muted}>No tutor applications yet.</p></div>;

  return (
    <div>
    {granter}
    <p className={styles.muted}>
      {q.data.items.length} applied · {count((t) => t.assistantDecision === "approved")} approved by the Tutor Assistant ·{" "}
      {count((t) => t.stage === "training")} in the course · {count((t) => t.stage === "fee")} owe the fee ·{" "}
      {count((t) => t.stage === "active")} verified · {count((t) => t.stage === "rejected")} rejected
    </p>
    <div className={styles.seg}>
      {FILTERS.map((f) => (
        <Button key={f.value} size="sm" variant={filter === f.value ? "primary" : "outline"} onClick={() => setFilter(f.value)}>{f.label}</Button>
      ))}
    </div>
    <ul className={styles.list}>
      {q.data.items.filter((t) => filter === "all" || (filter === "assistant" ? t.assistantDecision === "approved" : t.stage === filter)).map((t) => (
        <li key={t.id} className={styles.ticket}>
          <div className={styles.top}>
            <strong>{t.userName}</strong>
            <TutorStageBadge t={t} />
            {t.reviewedByAssistant && t.assistantDecision === "approved" && <Badge variant="outline">Tutor Assistant approved</Badge>}
            {t.accountState !== "active" && <AccountStateBadge state={t.accountState} until={t.suspendedUntil} />}
          </div>
          {t.reviewedByAssistant && (
            <p className={styles.muted}>
              <strong>Tutor Assistant:</strong> {t.assistantDecision === "approved" ? "approved this application" : "passed this to you for a decision"}
              {t.assistantNote ? `. ${t.assistantNote}` : ""}
            </p>
          )}
          {t.status === "pending" && !t.reviewedByAssistant && (
            <p className={styles.muted}>The Tutor Assistant will review this within 5 minutes of it arriving. You can also decide now.</p>
          )}
          <TutorProgress t={t} />
          <span className={styles.muted}>{t.userEmail} · {new Date(t.createdAt).toLocaleDateString()}</span>
          <p><strong>{t.headline}</strong></p>
          <p className={styles.muted}>{t.bio}</p>
          <p className={styles.muted}><strong>Subjects:</strong> {t.subjects} · <strong>Experience:</strong> {t.experienceYears} yr</p>
          {t.qualifications && <p className={styles.muted}><strong>Qualifications:</strong> {t.qualifications}</p>}
          {t.cvName === "Added by admin" ? (
            <p className={styles.muted}>Made a tutor by an admin (no CV)</p>
          ) : t.cvName === "" ? (
            <p className={styles.muted}>No CV uploaded (optional)</p>
          ) : t.cvUrl ? (
            <Button asChild size="sm" variant="outline">
              <a href={t.cvUrl} target="_blank" rel="noreferrer"><FileText size={14} /> Open CV ({t.cvName})</a>
            </Button>
          ) : (
            <p className={styles.muted}>CV link unavailable</p>
          )}
          {t.status === "pending" || t.tentative ? (
            <>
              {t.tentative && <p className={styles.muted}>This approval is tentative (made by the Tutor Assistant or on your behalf). Confirm it, or reject to revoke it.</p>}
              <Textarea
                rows={2}
                placeholder="Note to the applicant (required if you reject)"
                value={notes[t.id] ?? ""}
                onChange={(e) => setNotes((n) => ({ ...n, [t.id]: e.target.value }))}
              />
              <div className={styles.seg}>
                <Button size="sm" disabled={decide.isPending} onClick={() => decide.mutate({ id: t.id, approve: true, note: notes[t.id] ?? "" })}>{t.tentative ? "Confirm approval" : "Approve"}</Button>
                <Button size="sm" variant="destructive" disabled={decide.isPending} onClick={() => decide.mutate({ id: t.id, approve: false, note: notes[t.id] ?? "" })}>Reject</Button>
              </div>
            </>
          ) : (
            t.adminNote && <div className={styles.reply}><strong>Note:</strong> {t.adminNote}</div>
          )}
          {t.status === "approved" && (t.stage === "training" || t.stage === "fee") && <TutorFeeControl t={t} />}
          {t.status === "approved" && (
            manage === t.userId ? (
              <>
                <AccountControls
                  userId={t.userId}
                  name={t.userName}
                  email={t.userEmail}
                  status={{ state: t.accountState, suspendedUntil: t.suspendedUntil }}
                />
                <div><Button size="sm" variant="ghost" onClick={() => setManage(null)}>Close</Button></div>
              </>
            ) : (
              <div><Button size="sm" variant="outline" onClick={() => setManage(t.userId)}>Suspend or remove this tutor</Button></div>
            )
          )}
        </li>
      ))}
    </ul>
    </div>
  );
};