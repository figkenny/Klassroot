import { useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { Badge } from "./Badge";
import { Button } from "./Button";
import { Input } from "./Input";
import { Panel } from "./Panel";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "./Select";
import { Skeleton } from "./Skeleton";
import { AdminOwnerWithdraw } from "./AdminOwnerWithdraw";
import { useDebounce } from "../helpers/useDebounce";
import { formatNaira } from "../helpers/formatNaira";
import { getAdminEarnings } from "../endpoints/admin/earnings_GET.schema";
import styles from "./AdminEarnings.module.css";

const SOURCE_LABEL: Record<string, string> = {
  class: "Class fees",
  course: "Course fees",
  exam: "Exam fees",
  certificate: "Certificate fees",
  quiz: "Quiz Arena (admin share)",
  offerwall: "Offerwalls (estimated)",
  task: "Old task fees",
  invite: "Invite commissions paid out",
  tutor_fee: "Tutor platform fees",
  voucher_fee: "Gift voucher fees",
  withdrawal_fee: "Withdrawal fees",
  cashout_fee: "Gift money cash-out fees",
  pq_subscription: "Past Questions subscriptions",
  tutor_recruit: "Tutor recruiting commissions paid out",
  job: "Jobs marketplace fees",
};
const when = (iso: string | null) => (iso ? new Date(iso).toLocaleString([], { day: "numeric", month: "short", year: "numeric", hour: "numeric", minute: "2-digit" }) : "date not recorded");

// Admin: all the money the owner earns, line by line (what for, who paid, how much they paid, the percentage kept, and when).
export const AdminEarnings = () => {
  const [source, setSource] = useState("all");
  const [from, setFrom] = useState("");
  const [to, setTo] = useState("");
  const [text, setText] = useState("");
  const q = useDebounce(text, 350);
  const [page, setPage] = useState(1);
  const query = useQuery({
    queryKey: ["admin", "earnings", source, from, to, q, page],
    queryFn: () => getAdminEarnings({ source: source as never, from: from || undefined, to: to || undefined, q, page }),
  });
  const d = query.data;
  const pages = d ? Math.max(1, Math.ceil(d.total / d.pageSize)) : 1;
  const reset = () => setPage(1);

  return (
    <div className={styles.wrap}>
      <Panel title="Your earnings">
        {!d ? (
          <Skeleton style={{ height: 80 }} />
        ) : (
          <>
            <div className={styles.sums}>
              <div className={`${styles.sum} ${styles.sumHero}`}><b>{formatNaira(d.summary.allKobo)}</b><span>All time</span></div>
              <div className={styles.sum}><b>{formatNaira(d.summary.monthKobo)}</b><span>This month</span></div>
              <div className={styles.sum}><b>{formatNaira(d.summary.todayKobo)}</b><span>Today</span></div>
            </div>
            <div className={styles.sources}>
              {d.bySource.length === 0 ? (
                <p className={styles.muted}>No income in this period yet.</p>
              ) : (
                d.bySource.map((b) => (
                  <div key={b.source} className={styles.src}>
                    <span>{SOURCE_LABEL[b.source] ?? b.source} <span className={styles.muted}>· {b.count} payment{b.count === 1 ? "" : "s"} · {b.percent}% kept of {formatNaira(b.grossKobo)}</span></span>
                    <b className={`${styles.money} ${styles.share}`}>{formatNaira(b.shareKobo)}</b>
                  </div>
                ))
              )}
            </div>
            {d.notCounted.count > 0 && (
              <p className={styles.note}>
                {d.notCounted.count} old task fee{d.notCounted.count === 1 ? "" : "s"} ({formatNaira(d.notCounted.shareKobo)}) are listed below but not counted, because those tasks were posted by you and the workers were paid from your own funds.
              </p>
            )}
            <p className={styles.muted}>Refunded classes and courses are removed here, because the fee goes back to the student. Money paid to tutors, winners and members is not part of your earnings.</p>
          </>
        )}
      </Panel>

      <AdminOwnerWithdraw />

      <Panel title="Every payment">
        <div className={styles.bar}>
          <div className={styles.grow}>
            <Input placeholder="Search a name or a class/course title" value={text} onChange={(e) => { setText(e.target.value); reset(); }} aria-label="Search earnings" />
          </div>
          <Select value={source} onValueChange={(v) => { setSource(v); reset(); }}>
            <SelectTrigger style={{ minWidth: 170 }}><SelectValue /></SelectTrigger>
            <SelectContent>
              <SelectItem value="all">All income</SelectItem>
              {Object.entries(SOURCE_LABEL).map(([k, v]) => <SelectItem key={k} value={k}>{v}</SelectItem>)}
            </SelectContent>
          </Select>
          <label className={styles.dateLabel}>From<Input type="date" value={from} onChange={(e) => { setFrom(e.target.value); reset(); }} /></label>
          <label className={styles.dateLabel}>To<Input type="date" value={to} onChange={(e) => { setTo(e.target.value); reset(); }} /></label>
          {(from || to || text || source !== "all") && (
            <Button size="sm" variant="ghost" onClick={() => { setFrom(""); setTo(""); setText(""); setSource("all"); reset(); }}>Clear filters</Button>
          )}
        </div>

        {!d ? (
          <Skeleton style={{ height: 160 }} />
        ) : d.items.length === 0 ? (
          <p className={styles.muted}>Nothing matches.</p>
        ) : (
          <div>
            {d.items.map((r, i) => (
              <div key={`${r.source}-${i}-${r.at}`} className={`${styles.line} ${r.counted ? "" : styles.faded}`}>
                <div className={styles.main}>
                  <span className={styles.name}>{r.label}</span>
                  <span className={styles.muted}>
                    {SOURCE_LABEL[r.source] ?? r.source} · from <b>{r.fromName}</b>
                    {r.toName ? ` · for ${r.toName}` : ""}
                  </span>
                  <span className={styles.muted}>{when(r.at)}</span>
                  {r.note && <span className={styles.muted}>{r.note}</span>}
                </div>
                <div className={styles.side}>
                  <span className={`${styles.money} ${r.counted ? styles.share : ""}`}>{formatNaira(r.shareKobo)}</span>
                  <span className={styles.muted}>{r.percent}% of {formatNaira(r.grossKobo)}</span>
                  {!r.counted && <Badge variant="outline">Not counted</Badge>}
                </div>
              </div>
            ))}
          </div>
        )}
        {d && pages > 1 && (
          <div className={styles.pager}>
            <Button size="sm" variant="outline" disabled={page <= 1} onClick={() => setPage(page - 1)}>Previous</Button>
            <span className={styles.muted}>Page {page} of {pages} · {d.total} payments</span>
            <Button size="sm" variant="outline" disabled={page >= pages} onClick={() => setPage(page + 1)}>Next</Button>
          </div>
        )}
      </Panel>
    </div>
  );
};