import { useState } from "react";
import { Helmet } from "react-helmet";
import { useSearchParams } from "react-router-dom";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import { AppHeader } from "../components/AppHeader";
import { Badge } from "../components/Badge";
import { Button } from "../components/Button";
import { Input } from "../components/Input";
import { Panel } from "../components/Panel";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "../components/Select";
import { Skeleton } from "../components/Skeleton";
import { Textarea } from "../components/Textarea";
import { TicketThread } from "../components/TicketThread";
import { supportCategories } from "../helpers/supportCategories";
import { ticketStatusLabel, ticketStatusVariant } from "../helpers/ticketStatus";
import { formatChatTime } from "../helpers/formatChatTime";
import { formatNaira } from "../helpers/formatNaira";
import { getMyTickets } from "../endpoints/support/mine_GET.schema";
import { getMyRefunds } from "../endpoints/refund/mine_GET.schema";
import { postSupportCreate } from "../endpoints/support/create_POST.schema";
import styles from "./support.module.css";

export default function SupportPage() {
  const qc = useQueryClient();
  const [params] = useSearchParams();
  const [kind, setKind] = useState<"support" | "dispute">(params.get("kind") === "dispute" ? "dispute" : "support");
  const [category, setCategory] = useState("");
  const [subject, setSubject] = useState("");
  const [message, setMessage] = useState("");
  const [openId, setOpenId] = useState<number | null>(null);

  const mine = useQuery({ queryKey: ["support", "mine"], queryFn: getMyTickets });
  const refunds = useQuery({ queryKey: ["refunds", "mine"], queryFn: getMyRefunds });

  const create = useMutation({
    mutationFn: postSupportCreate,
    onSuccess: () => {
      toast.success("Your complaint has been received. Follow its status below.");
      setSubject("");
      setMessage("");
      setCategory("");
      qc.invalidateQueries({ queryKey: ["support"] });
    },
    onError: (e: Error) => toast.error(e.message),
  });

  const cats = supportCategories[kind];

  if (openId !== null) {
    return (
      <div className={styles.page}>
        <Helmet>
          <title>Support | Klassroot</title>
        </Helmet>
        <AppHeader />
        <TicketThread ticketId={openId} onBack={() => setOpenId(null)} />
      </div>
    );
  }

  return (
    <div className={styles.page}>
      <Helmet>
        <title>Support | Klassroot</title>
      </Helmet>
      <AppHeader />

      <Panel title="Send a complaint or open a dispute">
        <div className={styles.seg}>
          <Button variant={kind === "support" ? "primary" : "outline"} size="sm" onClick={() => { setKind("support"); setCategory(""); }}>
            Complaint or question
          </Button>
          <Button variant={kind === "dispute" ? "primary" : "outline"} size="sm" onClick={() => { setKind("dispute"); setCategory(""); }}>
            Dispute
          </Button>
        </div>
        <Select value={category || undefined} onValueChange={setCategory}>
          <SelectTrigger><SelectValue placeholder="What is this about?" /></SelectTrigger>
          <SelectContent>
            {cats.map(([key, label]) => (
              <SelectItem key={key} value={key}>{label}</SelectItem>
            ))}
          </SelectContent>
        </Select>
        <Input placeholder="Subject" maxLength={100} value={subject} onChange={(e) => setSubject(e.target.value)} />
        <Textarea
          rows={5}
          maxLength={1500}
          placeholder="Explain what happened. Include the class or course name, the other person's name and any dates."
          value={message}
          onChange={(e) => setMessage(e.target.value)}
        />
        <Button
          disabled={create.isPending || !category}
          onClick={() =>
            create.mutate({
              kind,
              category: category as (typeof supportCategories)["support"][number][0],
              subject,
              message,
            })
          }
        >
          Send to customer service
        </Button>
      </Panel>

      <Panel title="Your complaints">
        {!mine.data ? (
          <Skeleton style={{ height: 80 }} />
        ) : mine.data.items.length === 0 ? (
          <p className={styles.muted}>You haven't sent any complaints yet.</p>
        ) : (
          <ul className={styles.list}>
            {mine.data.items.map((t) => (
              <li key={t.id}>
                <button
                  className={styles.ticket}
                  style={{ all: "unset", boxSizing: "border-box", width: "100%", cursor: "pointer", display: "flex", flexDirection: "column", gap: 4, background: "var(--card)", border: "1.5px solid var(--border)", borderRadius: "var(--radius-md)", padding: "var(--spacing-3) var(--spacing-4)" }}
                  onClick={() => setOpenId(t.id)}
                >
                  <span className={styles.top}>
                    <strong>#{t.id} · {t.subject}</strong>
                    <Badge variant={ticketStatusVariant(t.status)}>{ticketStatusLabel(t.status)}</Badge>
                  </span>
                  <span className={styles.muted}>
                    {t.kind === "dispute" ? "Dispute" : "Complaint"} · opened {new Date(t.createdAt).toLocaleDateString()} · updated {formatChatTime(t.updatedAt)}
                    {t.assignedToName ? ` · handled by ${t.assignedToName}` : " · waiting for a representative"}
                  </span>
                </button>
              </li>
            ))}
          </ul>
        )}
      </Panel>

      {refunds.data && refunds.data.items.length > 0 && (
        <Panel title="Refund requests">
          <ul className={styles.list}>
            {refunds.data.items.map((r) => (
              <li key={r.id} className={styles.ticket}>
                <div className={styles.top}>
                  <strong>{r.title}</strong>
                  <Badge variant={r.status === "pending" ? "warning" : r.status === "approved" ? "success" : "destructive"}>{r.status}</Badge>
                </div>
                <span className={styles.muted}>{formatNaira(r.amountKobo)} · {new Date(r.createdAt).toLocaleDateString()}</span>
                {r.adminNote && <div className={styles.reply}><strong>Note:</strong> {r.adminNote}</div>}
              </li>
            ))}
          </ul>
        </Panel>
      )}
    </div>
  );
}
