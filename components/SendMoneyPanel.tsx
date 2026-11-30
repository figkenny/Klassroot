import { useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Send } from "lucide-react";
import { toast } from "sonner";
import { Badge } from "./Badge";
import { Button } from "./Button";
import { Input } from "./Input";
import { Panel } from "./Panel";
import { useMe } from "../helpers/useMe";
import { formatNaira } from "../helpers/formatNaira";
import { MAX_TRANSFER_KOBO, MIN_TRANSFER_KOBO, validTransferAmount } from "../helpers/transferRules";
import { getTransferLookup } from "../endpoints/transfer/lookup_GET.schema";
import { postTransferSend } from "../endpoints/transfer/send_POST.schema";
import { getTransferHistory } from "../endpoints/transfer/history_GET.schema";
import styles from "./SendMoneyPanel.module.css";

// Send money from your balance to another member. You check who it is first, then confirm.
export const SendMoneyPanel = () => {
  const qc = useQueryClient();
  const { data: me } = useMe();
  const [email, setEmail] = useState("");
  const [amount, setAmount] = useState("");
  const [note, setNote] = useState("");
  const [found, setFound] = useState<{ email: string; name: string } | null>(null);
  const history = useQuery({ queryKey: ["transfer", "history"], queryFn: getTransferHistory, staleTime: 15 * 1000 });

  const kobo = Math.round(Number(amount) * 100);

  const lookup = useMutation({
    mutationFn: getTransferLookup,
    onSuccess: (r, v) => setFound({ email: v.email, name: r.name }),
    onError: (e: Error) => {
      setFound(null);
      toast.error(e.message);
    },
  });

  const send = useMutation({
    mutationFn: postTransferSend,
    onSuccess: (r) => {
      toast.success(`${formatNaira(kobo)} sent to ${r.toName}`);
      setEmail("");
      setAmount("");
      setNote("");
      setFound(null);
      qc.invalidateQueries({ queryKey: ["transfer"] });
      qc.invalidateQueries({ queryKey: ["me"] });
      qc.invalidateQueries({ queryKey: ["wallet"] });
    },
    onError: (e: Error) => toast.error(e.message),
  });

  const confirmed = found !== null && found.email === email.trim();
  const tooMuch = validTransferAmount(kobo) && kobo > (me?.balanceKobo ?? 0);

  return (
    <Panel title="Send money to members" icon={Send} tone="green" description="Free and instant. Find the member by email, then confirm.">
      <div className={styles.col}>
        <p className={styles.muted}>
          Send from your balance (now {formatNaira(me?.balanceKobo ?? 0)}) to another Klassroot member, free of charge. {formatNaira(MIN_TRANSFER_KOBO)} to {formatNaira(MAX_TRANSFER_KOBO)} each time. Transfers can't be undone, so check the name before you send.
          The person can spend it on classes, courses and the Quiz Arena, and can withdraw it once it has been spent.
        </p>
        <div className={styles.row}>
          <Input
            type="email"
            value={email}
            onChange={(e) => {
              setEmail(e.target.value);
              setFound(null);
            }}
            placeholder="Their email address"
            aria-label="Recipient email"
            style={{ maxWidth: 300 }}
          />
          <Button variant="outline" disabled={lookup.isPending || !email.includes("@")} onClick={() => lookup.mutate({ email: email.trim() })}>
            {lookup.isPending ? "Checking…" : "Find"}
          </Button>
        </div>
        {confirmed && (
          <>
            <p className={styles.who}>Sending to {found.name}</p>
            <div className={styles.row}>
              <Input type="number" inputMode="decimal" value={amount} onChange={(e) => setAmount(e.target.value)} placeholder="Amount in Naira" aria-label="Amount in Naira" style={{ maxWidth: 200 }} />
            </div>
            <Input value={note} onChange={(e) => setNote(e.target.value)} maxLength={120} placeholder="A note (optional)" aria-label="Note" />
            {tooMuch && <p className={styles.muted}>Your balance is {formatNaira(me?.balanceKobo ?? 0)}. Add funds in Wallet first.</p>}
            <div className={styles.row}>
              <Button
                disabled={send.isPending || !validTransferAmount(kobo) || tooMuch}
                onClick={() => window.confirm(`Send ${formatNaira(kobo)} to ${found.name}? This can't be undone.`) && send.mutate({ email: email.trim(), amountKobo: kobo, note })}
              >
                <Send size={16} /> {send.isPending ? "Sending…" : validTransferAmount(kobo) ? `Send ${formatNaira(kobo)}` : "Send"}
              </Button>
            </div>
          </>
        )}
        {history.data && history.data.items.length > 0 && (
          <ul className={styles.list}>
            {history.data.items.map((t) => (
              <li key={t.id} className={styles.item}>
                <div>
                  <strong>{formatNaira(t.amountKobo)}</strong>{" "}
                  <span className={styles.muted}>
                    {t.direction === "sent" ? "to" : "from"} {t.otherName} · {new Date(t.createdAt).toLocaleDateString("en-NG", { timeZone: "Africa/Lagos", day: "numeric", month: "short" })}
                    {t.note ? ` · "${t.note}"` : ""}
                  </span>
                </div>
                <Badge variant={t.direction === "sent" ? "secondary" : "success"}>{t.direction === "sent" ? "Sent" : "Received"}</Badge>
              </li>
            ))}
          </ul>
        )}
      </div>
    </Panel>
  );
};
