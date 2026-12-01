import { BadgeCheck, Check, Circle, X } from "lucide-react";
import type { TutorApplicationRow } from "../endpoints/admin/tutors_GET.schema";
import styles from "./TutorProgress.module.css";

// The badge shown next to a tutor's name in the admin panel
export const TutorStageBadge = ({ t }: { t: TutorApplicationRow }) => {
  const map: Record<TutorApplicationRow["stage"], { cls: string; text: string }> = {
    none: { cls: styles.grey, text: "Not applied" },
    pending: { cls: styles.amber, text: "Applied" },
    rejected: { cls: styles.red, text: "Rejected" },
    training: { cls: styles.blue, text: "Approved · in training" },
    fee: { cls: styles.blue, text: "Course passed · fee due" },
    active: { cls: styles.green, text: "Verified tutor" },
  };
  const m = map[t.stage];
  return (
    <span className={`${styles.badge} ${m.cls}`}>
      {t.stage === "active" && <BadgeCheck size={14} />}
      {m.text}
    </span>
  );
};

type StepState = "done" | "now" | "todo" | "failed";

// Applied -> Tutor Assistant -> Admin approval -> Free course -> Platform fee -> Verified
export const TutorProgress = ({ t }: { t: TutorApplicationRow }) => {
  const approved = t.status === "approved";
  const rejected = t.status === "rejected";
  const gf = t.grandfathered === true;
  const steps: { label: string; state: StepState; note?: string }[] = [
    { label: "Applied", state: "done", note: new Date(t.createdAt).toLocaleDateString() },
    {
      label: "Tutor Assistant",
      state: t.reviewedByAssistant ? (t.assistantDecision === "approved" ? "done" : "now") : approved && gf ? "done" : "now",
      note: t.reviewedByAssistant ? (t.assistantDecision === "approved" ? "Approved" : "Passed to admin") : approved && gf ? "Skipped" : "Waiting",
    },
    {
      label: "Approved",
      state: rejected ? "failed" : approved ? "done" : "todo",
      note: rejected ? "Rejected" : approved ? "Yes" : "Pending",
    },
    {
      label: "Free course",
      state: gf || t.trainingPassedAt ? "done" : approved ? "now" : "todo",
      note: gf ? "Not needed" : t.trainingPassedAt ? new Date(t.trainingPassedAt).toLocaleDateString() : undefined,
    },
    {
      label: "Platform fee",
      state: gf || t.feePaidAt ? "done" : approved && t.trainingPassedAt ? "now" : "todo",
      note: gf ? "Not needed" : t.feePaidAt ? new Date(t.feePaidAt).toLocaleDateString() : undefined,
    },
    { label: "Verified", state: t.stage === "active" ? "done" : "todo" },
  ];
  return (
    <ol className={styles.steps}>
      {steps.map((s) => (
        <li key={s.label} className={`${styles.step} ${styles[s.state]}`}>
          <span className={styles.dot}>
            {s.state === "done" ? <Check size={12} /> : s.state === "failed" ? <X size={12} /> : <Circle size={8} />}
          </span>
          <span className={styles.label}>{s.label}</span>
          {s.note && <span className={styles.note}>{s.note}</span>}
        </li>
      ))}
    </ol>
  );
};
