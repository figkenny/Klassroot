import { useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { Wallet } from "lucide-react";
import { Badge } from "./Badge";
import { Button } from "./Button";
import { Input } from "./Input";
import { Panel } from "./Panel";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "./Select";
import { Skeleton } from "./Skeleton";
import { useDebounce } from "../helpers/useDebounce";
import { formatNaira } from "../helpers/formatNaira";
import { getAdminDeposits } from "../endpoints/admin/deposits_GET.schema";
import styles from "./AdminEarnings.module.css";

const when = (d: Date) => new Date(d).toLocaleString([], { day: "numeric", month: "short", year: "numeric", hour: "numeric", minute: "2-digit" });
const statusVariant = { confirmed: "success", pending: "warning", rejected: "destructive" } as const;
const statusText = { confirmed: "Confirmed", pending: "Pending", rejected: "Rejected" } as const;
const METHOD: Record<string, string> = { paystack: "Paystack", flutterwave: "Flutterwave", manual: "Bank transfer" };

// Admin: the record of every deposit — who paid, how much, how, and when.
export const AdminDeposits = () => {
  const [status, setStatus] = useState("confirmed");
  const [text, setText] = useState("");
  const q = useDebounce(text, 350);
  const [page, setPage] = useState(1);
  const query = useQuery({
    queryKey: ["admin", "deposits", status, q, page],
    queryFn: () => getAdminDeposits({ status: status as never, q, page }),
  });
  const d = query.data;
  const pages = d ? Math.max(1, Math.ceil(d.total / d.pageSize)) : 1;

  return (
    <div className={styles.wrap}>
      <Panel title="Deposits" icon={Wallet} tone="brand" description="Everything members have paid into their balances.">
        {d && (
          <div className={styles.sums}>
            <div className={`${styles.sum} ${styles.sumHero}`}><b>{formatNaira(d.sumKobo)}</b><span>{status === "all" ? "All deposits" : `${statusText[status as keyof typeof statusText]} deposits`}</span></div>
            <div className={styles.sum}><b>{d.total}</b><span>Records</span></div>
          </div>
        )}
        <div className={styles.bar}>
          <div className={styles.grow}>
            <Input placeholder="Search a name, email or reference" value={text} onChange={(e) => { setText(e.target.value); setPage(1); }} aria-label="Search deposits" />
          </div>
          <Select value={status} onValueChange={(v) => { setStatus(v); setPage(1); }}>
            <SelectTrigger style={{ minWidth: 150 }}><SelectValue /></SelectTrigger>
            <SelectContent>
              <SelectItem value="confirmed">Confirmed</SelectItem>
              <SelectItem value="pending">Pending</SelectItem>
              <SelectItem value="rejected">Rejected</SelectItem>
              <SelectItem value="all">All</SelectItem>
            </SelectContent>
          </Select>
        </div>

        {!d ? (
          <Skeleton style={{ height: 200 }} />
        ) : d.items.length === 0 ? (
          <p className={styles.muted}>No deposits match.</p>
        ) : (
          <div>
            {d.items.map((r) => (
              <div key={r.id} className={styles.line}>
                <div className={styles.main}>
                  <span className={styles.name}>{r.userName}</span>
                  <span className={styles.muted}>{r.userEmail}</span>
                  <span className={styles.muted}>{METHOD[r.method] ?? r.method} · {when(r.processedAt ?? r.createdAt)}</span>
                  <span className={styles.muted}>Ref: {r.reference}</span>
                </div>
                <div className={styles.side}>
                  <span className={`${styles.money} ${r.status === "confirmed" ? styles.share : ""}`}>{formatNaira(r.amountKobo)}</span>
                  <Badge variant={statusVariant[r.status]}>{statusText[r.status]}</Badge>
                </div>
              </div>
            ))}
          </div>
        )}
        {d && pages > 1 && (
          <div className={styles.pager}>
            <Button size="sm" variant="outline" disabled={page <= 1} onClick={() => setPage(page - 1)}>Previous</Button>
            <span className={styles.muted}>Page {page} of {pages}</span>
            <Button size="sm" variant="outline" disabled={page >= pages} onClick={() => setPage(page + 1)}>Next</Button>
          </div>
        )}
      </Panel>
    </div>
  );
};
