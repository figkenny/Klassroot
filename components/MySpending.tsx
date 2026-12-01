import { useQuery } from "@tanstack/react-query";
import { ReceiptText } from "lucide-react";
import { Panel } from "./Panel";
import { Skeleton } from "./Skeleton";
import { formatNaira } from "../helpers/formatNaira";
import { MOVED_KEYS, SPEND_LABEL } from "../helpers/spendRules";
import { getMySpending } from "../endpoints/income/spending_GET.schema";
import styles from "./MyIncome.module.css";

// A member's own spending: today, this month, all time, by category, and the latest payments.
export const MySpending = () => {
  const q = useQuery({ queryKey: ["income", "spending"], queryFn: getMySpending, staleTime: 0, refetchOnWindowFocus: true, refetchOnMount: "always" });
  if (q.error && !q.data) return <p className={styles.muted}>{(q.error as Error).message}</p>;
  if (!q.data) return <Skeleton style={{ height: 160 }} />;
  const d = q.data;
  const spent = d.sources.filter((s) => !MOVED_KEYS.includes(s.key));
  const moved = d.sources.filter((s) => MOVED_KEYS.includes(s.key));
  return (
    <div className={styles.wrap}>
      <div className={styles.hero}>
        <span>Total spent on Klassroot</span>
        <b>{formatNaira(d.allKobo)}</b>
      </div>
      <div className={styles.stats}>
        <div className={styles.stat}><span className={styles.muted}>Today</span><b>{formatNaira(d.todayKobo)}</b></div>
        <div className={styles.stat}><span className={styles.muted}>This month</span><b>{formatNaira(d.monthKobo)}</b></div>
        <div className={styles.stat}><span className={styles.muted}>All time</span><b>{formatNaira(d.allKobo)}</b></div>
      </div>
      <Panel title="Where your money went" icon={ReceiptText} description="Refunds are taken off automatically.">
        {spent.length === 0 ? (
          <p className={styles.muted}>You haven't spent anything yet.</p>
        ) : (
          <ul className={styles.list}>
            {spent.map((s) => (
              <li key={s.key}>
                <div className={styles.row}>
                  <div className={styles.grow}>
                    <strong>{SPEND_LABEL[s.key]}</strong>
                    <div className={styles.muted}>Today {formatNaira(s.todayKobo)} · This month {formatNaira(s.monthKobo)}</div>
                    <div className={styles.bar}><div className={styles.fill} style={{ width: `${d.allKobo ? Math.round((s.totalKobo / d.allKobo) * 100) : 0}%` }} /></div>
                  </div>
                  <span className={styles.out}>{formatNaira(s.totalKobo)}</span>
                </div>
              </li>
            ))}
          </ul>
        )}
      </Panel>
      {moved.length > 0 && (
        <Panel title="Money you moved out" description="Not counted as spending.">
          <ul className={styles.list}>
            {moved.map((s) => (
              <li key={s.key} className={styles.row}>
                <strong>{SPEND_LABEL[s.key]}</strong>
                <span className={styles.out}>{formatNaira(s.totalKobo)}</span>
              </li>
            ))}
          </ul>
        </Panel>
      )}
      <Panel title="Latest payments">
        {d.recent.length === 0 ? (
          <p className={styles.muted}>Your latest payments will appear here.</p>
        ) : (
          <ul className={styles.list}>
            {d.recent.map((e) => (
              <li key={e.id} className={styles.row}>
                <div className={styles.grow}>
                  <strong>{SPEND_LABEL[e.key]}</strong>
                  <div className={styles.muted}>{e.note ?? ""} {new Date(e.createdAt).toLocaleString([], { timeZone: "Africa/Lagos", day: "numeric", month: "short", hour: "2-digit", minute: "2-digit" })}</div>
                </div>
                <span className={styles.out}>-{formatNaira(e.amountKobo)}</span>
              </li>
            ))}
          </ul>
        )}
      </Panel>
    </div>
  );
};
