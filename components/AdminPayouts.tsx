import { useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { Badge } from "./Badge";
import { Button } from "./Button";
import { Input } from "./Input";
import { Skeleton } from "./Skeleton";
import { useDebounce } from "../helpers/useDebounce";
import { formatNaira } from "../helpers/formatNaira";
import { getAdminPayouts } from "../endpoints/admin/payouts_GET.schema";
import styles from "./AdminPayouts.module.css";

const when = (iso: string | null) =>
  iso ? new Date(iso).toLocaleString([], { timeZone: "Africa/Lagos", day: "numeric", month: "short", year: "numeric", hour: "2-digit", minute: "2-digit" }) : "—";

// Admin: the full record of money paid out to members, with who received it and where it went.
export const AdminPayouts = () => {
  const [text, setText] = useState("");
  const [page, setPage] = useState(0);
  const q = useDebounce(text, 350);
  const query = useQuery({ queryKey: ["admin", "payouts", q, page], queryFn: () => getAdminPayouts({ q: q || undefined, page }) });
  const d = query.data;
  return (
    <div className={styles.wrap}>
      {d && (
        <div className={styles.hero}>
          <span>{q ? "Paid out (matching your search)" : "Total paid out"} · {d.count} payment{d.count === 1 ? "" : "s"}</span>
          <b>{formatNaira(d.totalKobo)}</b>
        </div>
      )}
      <Input placeholder="Search by name, email, account name or account number" value={text} onChange={(e) => { setText(e.target.value); setPage(0); }} />
      {query.isLoading && <Skeleton style={{ height: 160 }} />}
      {query.error && <p className={styles.muted}>{(query.error as Error).message}</p>}
      {d && d.payouts.length === 0 && <p className={styles.muted}>No paid withdrawals found.</p>}
      <ul className={styles.list}>
        {d?.payouts.map((p) => (
          <li key={p.id} className={styles.item}>
            <div className={styles.top}>
              <div>
                <strong>{p.userName}</strong>
                <div className={styles.muted}>{p.userEmail}</div>
              </div>
              <div>
                <div className={styles.amount}>{formatNaira(p.amountKobo)}</div>
                {p.feeKobo > 0 && <div className={styles.muted}>requested {formatNaira(p.requestedKobo)}, fee {formatNaira(p.feeKobo)}</div>}
              </div>
            </div>
            <div className={styles.bank}>
              <Badge variant="secondary">{p.method === "bank" ? "Bank transfer" : p.method}</Badge>{" "}
              {p.bankName} · {p.accountNumber} · {p.accountName}
              {p.payoutUsdMicro !== null && <> · ${(p.payoutUsdMicro / 1_000_000).toFixed(2)} sent</>}
            </div>
            <div className={styles.muted}>Requested {when(p.requestedAt)} · Paid {when(p.paidAt)}</div>
          </li>
        ))}
      </ul>
      {d && (page > 0 || d.hasMore) && (
        <div className={styles.pager}>
          <Button size="sm" variant="outline" disabled={page === 0} onClick={() => setPage((x) => x - 1)}>Previous</Button>
          <Button size="sm" variant="outline" disabled={!d.hasMore} onClick={() => setPage((x) => x + 1)}>Next</Button>
        </div>
      )}
    </div>
  );
};
