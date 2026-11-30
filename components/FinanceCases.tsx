import { useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Plus, Send } from "lucide-react";
import { BackLink } from "./BackLink";
import { toast } from "sonner";
import { Badge } from "./Badge";
import { Button } from "./Button";
import { Input } from "./Input";
import { Skeleton } from "./Skeleton";
import { Textarea } from "./Textarea";
import { formatChatTime } from "../helpers/formatChatTime";
import { getFinanceCases } from "../endpoints/finance/cases_GET.schema";
import { getFinanceCase } from "../endpoints/finance/case_GET.schema";
import { postFinanceCaseCreate } from "../endpoints/finance/case_create_POST.schema";
import { postFinanceCaseReply } from "../endpoints/finance/case_reply_POST.schema";
import { postFinanceCaseStatus } from "../endpoints/finance/case_status_POST.schema";
import styles from "./Finance.module.css";

const CaseThread = ({ id, onBack }: { id: number; onBack: () => void }) => {
  const qc = useQueryClient();
  const [text, setText] = useState("");
  const q = useQuery({ queryKey: ["finance", "case", id], queryFn: () => getFinanceCase(id) });
  const refresh = () => qc.invalidateQueries({ queryKey: ["finance"] });
  const onError = (e: Error) => toast.error(e.message);
  const reply = useMutation({ mutationFn: postFinanceCaseReply, onSuccess: () => { setText(""); refresh(); }, onError });
  const status = useMutation({ mutationFn: postFinanceCaseStatus, onSuccess: () => { toast.success("Case updated"); refresh(); }, onError });

  if (!q.data) return q.error ? <p className={styles.muted}>{(q.error as Error).message}</p> : <Skeleton style={{ height: 200 }} />;
  const c = q.data;

  return (
    <div className={styles.wrap}>
      <BackLink onClick={onBack} tone="brand">Back to cases</BackLink>
      <div className={styles.card}>
        <div className={styles.rowTop}>
          <strong>#{c.id} · {c.subject}</strong>
          <Badge variant={c.status === "resolved" ? "success" : "warning"}>{c.status === "resolved" ? "Resolved" : "Open"}</Badge>
        </div>
        <p className={styles.muted}>
          Opened by {c.openedByName}
          {c.memberEmail ? ` · member: ${c.memberEmail}` : ""}
          {c.withdrawalId ? ` · withdrawal KR-WD-${c.withdrawalId}` : ""}
        </p>
        <div className={styles.thread}>
          {c.messages.map((m) => (
            <div key={m.id} className={`${styles.msg} ${m.fromFinance ? styles.msgFinance : ""}`}>
              <span className={styles.who}>
                {m.mine ? "You" : m.authorName}{m.fromFinance ? " (Finance)" : " (Customer service)"} · {formatChatTime(m.createdAt)}
              </span>
              <span className={styles.msgBody}>{m.body}</span>
            </div>
          ))}
        </div>
        <Textarea rows={3} maxLength={1500} placeholder="Write a message…" value={text} onChange={(e) => setText(e.target.value)} />
        <div className={styles.bar}>
          <Button disabled={reply.isPending || !text.trim()} onClick={() => reply.mutate({ caseId: c.id, body: text })}>
            <Send size={14} /> Send
          </Button>
          {c.isFinance && (
            <Button
              variant="outline"
              disabled={status.isPending}
              onClick={() => status.mutate({ caseId: c.id, status: c.status === "resolved" ? "open" : "resolved" })}
            >
              {c.status === "resolved" ? "Re-open" : "Mark as resolved"}
            </Button>
          )}
        </div>
      </div>
    </div>
  );
};

// Payment complaints passed between customer service and Finance. Representatives open a case and follow their own;
// Finance sees them all and replies.
export const FinanceCases = ({ canCreate }: { canCreate: boolean }) => {
  const qc = useQueryClient();
  const [view, setView] = useState<"open" | "resolved">("open");
  const [openId, setOpenId] = useState<number | null>(null);
  const [form, setForm] = useState(false);
  const [f, setF] = useState({ subject: "", memberEmail: "", body: "" });
  const q = useQuery({ queryKey: ["finance", "cases", view], queryFn: () => getFinanceCases(view) });

  const create = useMutation({
    mutationFn: postFinanceCaseCreate,
    onSuccess: (r) => {
      toast.success("Sent to the Finance Department");
      setF({ subject: "", memberEmail: "", body: "" });
      setForm(false);
      qc.invalidateQueries({ queryKey: ["finance"] });
      setOpenId(r.id);
    },
    onError: (e: Error) => toast.error(e.message),
  });

  if (openId !== null) return <CaseThread id={openId} onBack={() => setOpenId(null)} />;

  return (
    <div className={styles.wrap}>
      <div className={styles.bar}>
        <Button size="sm" variant={view === "open" ? "primary" : "outline"} onClick={() => setView("open")}>Open</Button>
        <Button size="sm" variant={view === "resolved" ? "primary" : "outline"} onClick={() => setView("resolved")}>Resolved</Button>
        {canCreate && (
          <Button size="sm" variant="outline" onClick={() => setForm(!form)}>
            <Plus size={14} /> {form ? "Cancel" : "Send a payment complaint to Finance"}
          </Button>
        )}
      </div>

      {form && (
        <div className={styles.card}>
          <Input placeholder="Short title, e.g. Withdrawal not received" maxLength={120} value={f.subject} onChange={(e) => setF({ ...f, subject: e.target.value })} />
          <Input type="email" placeholder="The member's email (optional)" value={f.memberEmail} onChange={(e) => setF({ ...f, memberEmail: e.target.value })} />
          <Textarea rows={4} maxLength={1500} placeholder="What did the member report? Include the amount, date and bank details if you have them." value={f.body} onChange={(e) => setF({ ...f, body: e.target.value })} />
          <div className={styles.bar}>
            <Button
              disabled={create.isPending || f.subject.trim().length < 3 || f.body.trim().length < 5}
              onClick={() => create.mutate({ subject: f.subject, body: f.body, memberEmail: f.memberEmail })}
            >
              <Send size={14} /> Send to Finance
            </Button>
          </div>
        </div>
      )}

      {!q.data ? (
        <Skeleton style={{ height: 120 }} />
      ) : q.data.items.length === 0 ? (
        <p className={styles.muted}>No payment complaints here.</p>
      ) : (
        <ul className={styles.list}>
          {q.data.items.map((c) => (
            <li key={c.id}>
              <button className={styles.caseItem} onClick={() => setOpenId(c.id)}>
                <span className={styles.rowTop}>
                  <strong>#{c.id} · {c.subject}</strong>
                  <Badge variant={c.status === "resolved" ? "success" : "warning"}>{c.status === "resolved" ? "Resolved" : "Open"}</Badge>
                </span>
                <span className={styles.muted}>
                  {q.data.isFinance ? `From ${c.openedByName} · ` : ""}{c.memberEmail ? `${c.memberEmail} · ` : ""}updated {formatChatTime(c.updatedAt)}
                </span>
                <span className={styles.preview}>{c.lastMessage}</span>
              </button>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
};
