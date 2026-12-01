import { useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Send } from "lucide-react";
import { BackLink } from "./BackLink";
import { toast } from "sonner";
import { Badge } from "./Badge";
import { Button } from "./Button";
import { Skeleton } from "./Skeleton";
import { Textarea } from "./Textarea";
import { formatChatTime } from "../helpers/formatChatTime";
import { ticketStatusLabel, ticketStatusVariant } from "../helpers/ticketStatus";
import { getTicket } from "../endpoints/support/ticket_GET.schema";
import { postTicketReply } from "../endpoints/support/reply_POST.schema";
import { postTicketStatus } from "../endpoints/support/status_POST.schema";
import { postTicketClaim } from "../endpoints/support/claim_POST.schema";
import { postTicketAssign } from "../endpoints/support/assign_POST.schema";
import { getSupportAgents } from "../endpoints/admin/agents_GET.schema";
import styles from "./SupportDesk.module.css";

// One complaint and its conversation. Members use it to follow their complaint and write back; the support team
// uses it to answer, take ownership and update the status.
export const TicketThread = ({ ticketId, onBack }: { ticketId: number; onBack: () => void }) => {
  const qc = useQueryClient();
  const [text, setText] = useState("");
  const key = ["support", "ticket", ticketId];
  const q = useQuery({ queryKey: key, queryFn: () => getTicket(ticketId) });
  const agents = useQuery({
    queryKey: ["admin", "agents"],
    queryFn: getSupportAgents,
    enabled: !!q.data?.isAdmin,
  });
  const refresh = () => {
    qc.invalidateQueries({ queryKey: ["support"] });
    qc.invalidateQueries({ queryKey: ["admin", "agents"] });
  };
  const onError = (e: Error) => toast.error(e.message);

  const reply = useMutation({ mutationFn: postTicketReply, onSuccess: () => { setText(""); refresh(); }, onError });
  const status = useMutation({ mutationFn: postTicketStatus, onSuccess: () => { toast.success("Status updated"); refresh(); }, onError });
  const claim = useMutation({ mutationFn: postTicketClaim, onSuccess: () => { toast.success("This complaint is now yours"); refresh(); }, onError });
  const assign = useMutation({ mutationFn: postTicketAssign, onSuccess: () => { toast.success("Complaint reassigned"); refresh(); }, onError });

  if (!q.data) {
    return q.error ? (
      <div className={styles.card}>
        <p className={styles.muted}>{(q.error as Error).message}</p>
        <Button variant="outline" onClick={onBack}>Back</Button>
      </div>
    ) : (
      <Skeleton style={{ height: 200 }} />
    );
  }
  const t = q.data;

  return (
    <div className={styles.wrap}>
      <BackLink onClick={onBack} tone="brand">Back to complaints</BackLink>

      <div className={styles.card}>
        <div className={styles.top}>
          <strong>#{t.id} · {t.subject}</strong>
          <Badge variant={ticketStatusVariant(t.status)}>{ticketStatusLabel(t.status)}</Badge>
        </div>
        <p className={styles.muted}>
          {t.kind === "dispute" ? "Dispute" : "Complaint"} · {t.category.replace(/_/g, " ")} · opened {new Date(t.createdAt).toLocaleDateString()}
          {t.canStaff ? ` · from ${t.userName}` : ""}
          {" · "}
          {t.assignedToName ? `handled by ${t.assignedToName}` : "waiting for a representative"}
        </p>

        <div className={styles.thread}>
          {t.messages.map((m, i) => (
            <div key={`${m.id}-${i}`} className={`${styles.msg} ${m.isStaff ? styles.msgStaff : ""}`}>
              <span className={styles.who}>
                {m.authorName}{m.isStaff ? " (support team)" : ""} · {formatChatTime(m.createdAt)}
              </span>
              <span className={styles.msgBody}>{m.body}</span>
            </div>
          ))}
        </div>

        <Textarea
          rows={3}
          maxLength={1500}
          placeholder={t.status === "resolved" ? "Write back to re-open this complaint…" : "Write a message…"}
          value={text}
          onChange={(e) => setText(e.target.value)}
        />
        <div className={styles.actions}>
          <Button disabled={reply.isPending || !text.trim()} onClick={() => reply.mutate({ ticketId: t.id, body: text })}>
            <Send size={14} /> Send
          </Button>
        </div>

        {t.canStaff && (
          <div className={styles.actions}>
            {t.assignedToId === null && !t.isAdmin && (
              <Button size="sm" variant="outline" disabled={claim.isPending} onClick={() => claim.mutate({ ticketId: t.id })}>Take this complaint</Button>
            )}
            {t.status !== "in_progress" && t.status !== "resolved" && (
              <Button size="sm" variant="outline" disabled={status.isPending} onClick={() => status.mutate({ ticketId: t.id, status: "in_progress" })}>Mark as being handled</Button>
            )}
            {t.status !== "resolved" && (
              <Button size="sm" disabled={status.isPending} onClick={() => status.mutate({ ticketId: t.id, status: "resolved" })}>Mark as resolved</Button>
            )}
            {t.isAdmin && (
              <select
                className={styles.select}
                aria-label="Assign to a representative"
                value={t.assignedToId ?? ""}
                onChange={(e) => assign.mutate({ ticketId: t.id, agentId: e.target.value ? Number(e.target.value) : null })}
              >
                <option value="">Unassigned</option>
                {(agents.data?.items ?? []).map((a) => (
                  <option key={a.userId} value={a.userId}>{a.name}</option>
                ))}
              </select>
            )}
          </div>
        )}
      </div>
    </div>
  );
};