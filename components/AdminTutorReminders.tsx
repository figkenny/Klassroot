import { useEffect, useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { BellRing, Mail, RotateCcw, Send } from "lucide-react";
import { toast } from "sonner";
import { Button } from "./Button";
import { Input } from "./Input";
import { Skeleton } from "./Skeleton";
import { Switch } from "./Switch";
import { Textarea } from "./Textarea";
import { REMINDER_TEMPLATES, fillReminder, type ReminderStage } from "../helpers/tutorReminders";
import { getTutorReminders } from "../endpoints/admin/tutor_reminders_GET.schema";
import { postTutorRemind } from "../endpoints/admin/tutor_remind_POST.schema";
import styles from "../pages/support.module.css";
import own from "./AdminTutorReminders.module.css";

const when = (iso: string | null) =>
  iso ? new Date(iso).toLocaleString("en-NG", { day: "numeric", month: "short", hour: "numeric", minute: "2-digit" }) : null;

// Admin: remind approved tutors, as Klassroot, to finish the step they are stuck on. Each reminder goes to the tutor's
// dashboard notifications and (if switched on) their registered email.
export const AdminTutorReminders = () => {
  const qc = useQueryClient();
  const q = useQuery({ queryKey: ["admin", "tutor-reminders"], queryFn: getTutorReminders });
  const [stage, setStage] = useState<ReminderStage>("course");
  const [title, setTitle] = useState(REMINDER_TEMPLATES.course.title);
  const [body, setBody] = useState(REMINDER_TEMPLATES.course.body);
  const [email, setEmail] = useState(true);
  const [confirming, setConfirming] = useState(false);

  // picking a stage loads its ready-made message (the admin can still edit it)
  useEffect(() => {
    setTitle(REMINDER_TEMPLATES[stage].title);
    setBody(REMINDER_TEMPLATES[stage].body);
    setConfirming(false);
  }, [stage]);

  const send = useMutation({
    mutationFn: postTutorRemind,
    onSuccess: (r) => {
      setConfirming(false);
      if (r.test) {
        toast.success(r.emailed ? "Test sent to your notifications and your email." : "Test sent to your notifications.");
        return;
      }
      const mail = email ? ` ${r.emailed} email${r.emailed === 1 ? "" : "s"} sent${r.emailFailed ? `, ${r.emailFailed} failed` : ""}.` : "";
      toast.success(`Reminder sent to ${r.sent} tutor${r.sent === 1 ? "" : "s"}.${mail}${r.remaining ? ` ${r.remaining} more are waiting: press Send again.` : ""}`, { duration: 10000 });
      qc.invalidateQueries({ queryKey: ["admin", "tutor-reminders"] });
    },
    onError: (e: Error) => { setConfirming(false); toast.error(e.message); },
  });

  if (q.error && !q.data) return <p className={styles.muted}>{(q.error as Error).message}</p>;
  if (!q.data) return <Skeleton style={{ height: 160 }} />;

  const cur = q.data.stages.find((s) => s.stage === stage)!;
  const toSend = Math.min(cur.due, q.data.batch);
  const preview = { title: fillReminder(title, { name: "Chidi", feeKobo: 500_000 }), body: fillReminder(body, { name: "Chidi", feeKobo: 500_000 }) };

  return (
    <div className={`${styles.ticket} ${own.panel}`}>
      <strong style={{ display: "flex", alignItems: "center", gap: 8 }}><BellRing size={18} /> Message tutors</strong>
      <p className={styles.muted}>
        Remind tutors to finish onboarding, or send an announcement to verified tutors. Sent as Klassroot to the tutor's dashboard{email ? " and registered email" : ""}. Each tutor gets the same reminder at most once every {q.data.gapDays} days,
        and suspended or removed members are skipped.
      </p>

      <div className={own.stages}>
        {q.data.stages.map((s) => (
          <Button key={s.stage} size="sm" className={own.wrapBtn} variant={stage === s.stage ? "primary" : "outline"} onClick={() => setStage(s.stage)}>
            {REMINDER_TEMPLATES[s.stage].label} ({s.total})
          </Button>
        ))}
      </div>

      <p className={styles.muted} style={{ margin: "4px 0" }}>
        <b>Who:</b> {REMINDER_TEMPLATES[stage].who}. {cur.total} in all, {cur.due} can be reminded now.
        {cur.names.length > 0 && <> e.g. {cur.names.join(", ")}{cur.total > cur.names.length ? "…" : ""}</>}
        {cur.lastSentAt && <><br />Last sent {when(cur.lastSentAt)} to {cur.lastSentCount} tutor{cur.lastSentCount === 1 ? "" : "s"}.</>}
      </p>

      <label className={styles.muted}>Title</label>
      <Input value={title} maxLength={120} onChange={(e) => setTitle(e.target.value)} />
      <label className={styles.muted}>Message</label>
      <Textarea rows={8} value={body} maxLength={2000} onChange={(e) => setBody(e.target.value)} />
      <p className={styles.muted} style={{ fontSize: 12 }}>
        {"{name}"} becomes the tutor's first name{stage === "letter_fee" ? " and {fee} their platform fee" : ""}. The email adds a greeting, a “{REMINDER_TEMPLATES[stage].button}” button and the Klassroot sign-off.
      </p>

      <details>
        <summary className={styles.muted} style={{ cursor: "pointer" }}>Preview (as tutor “Chidi”)</summary>
        <div className={own.preview}>
          <b>{preview.title}</b>
          {"\n\n"}{preview.body}
        </div>
      </details>

      <div className={styles.seg} style={{ alignItems: "center" }}>
        <label style={{ display: "flex", alignItems: "center", gap: 8 }}>
          <Switch checked={email} onCheckedChange={setEmail} /> <Mail size={16} /> Also send by email
        </label>
        <Button variant="ghost" size="sm" onClick={() => { setTitle(REMINDER_TEMPLATES[stage].title); setBody(REMINDER_TEMPLATES[stage].body); }}>
          <RotateCcw size={14} /> Reset message
        </Button>
      </div>

      <div className={own.actions}>
        <Button variant="outline" className={own.wrapBtn} disabled={send.isPending} onClick={() => send.mutate({ stage, title, body, email, test: true })}>
          Send a test to me
        </Button>
        <Button
          className={own.wrapBtn}
          variant={confirming ? "destructive" : "primary"}
          disabled={send.isPending || toSend === 0}
          onClick={() => (confirming ? send.mutate({ stage, title, body, email, test: false }) : setConfirming(true))}
        >
          <Send size={16} />
          {send.isPending ? "Sending…" : toSend === 0 ? "No one to remind right now" : confirming ? `Tap again to send to ${toSend}` : `Send to ${toSend} tutor${toSend === 1 ? "" : "s"}`}
        </Button>
      </div>
      {cur.due > q.data.batch && <p className={styles.muted} style={{ fontSize: 12 }}>One press reaches {q.data.batch} tutors; press again for the next group.</p>}
    </div>
  );
};
