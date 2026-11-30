import { useQuery } from "@tanstack/react-query";
import { TrendingUp } from "lucide-react";
import { Panel } from "./Panel";
import { Skeleton } from "./Skeleton";
import { formatNaira } from "../helpers/formatNaira";
import { INCOME_LABEL } from "../helpers/incomeRules";
import { getMyIncome } from "../endpoints/income/mine_GET.schema";
import styles from "./MyIncome.module.css";

// A member's own earnings: today, this month, all time, by source, and the latest payments.
// It refreshes whenever the tab or window is opened again, so new earnings appear without a reload.
export const MyIncome = () => {
  const q = useQuery({ queryKey: ["income", "mine"], queryFn: getMyIncome, staleTime: 0, refetchOnWindowFocus: true, refetchOnMount: "always" });
  if (q.error && !q.data) return <p className={styles.muted}>{(q.error as Error).message}</p>;
  if (!q.data) return <Skeleton style={{ height: 160 }} />;
  const d = q.data;
  return (
    <div className={styles.wrap}>
      <div className={styles.hero}>
        <span>Total earned on Klassroot</span>
        <b>{formatNaira(d.allKobo)}</b>
      </div>
      <div className={styles.stats}>
        <div className={styles.stat}><span className={styles.muted}>Today</span><b>{formatNaira(d.todayKobo)}</b></div>
        <div className={styles.stat}><span className={styles.muted}>This month</span><b>{formatNaira(d.monthKobo)}</b></div>
        <div className={styles.stat}><span className={styles.muted}>All time</span><b>{formatNaira(d.allKobo)}</b></div>
      </div>
      <Panel title="Where your income comes from" icon={TrendingUp} description="Only money you earned. Deposits, transfers and refunds are not counted.">
        {d.sources.length === 0 ? (
          <p className={styles.muted}>Nothing earned yet. Teach a class, do a job or service, win a quiz or invite friends and it shows here.</p>
        ) : (
          <ul className={styles.list}>
            {d.sources.map((s) => (
              <li key={s.kind}>
                <div className={styles.row}>
                  <div className={styles.grow}>
                    <strong>{INCOME_LABEL[s.kind]}</strong>
                    <div className={styles.muted}>Today {formatNaira(s.todayKobo)} · This month {formatNaira(s.monthKobo)}</div>
                    <div className={styles.bar}><div className={styles.fill} style={{ width: `${d.allKobo ? Math.round((s.totalKobo / d.allKobo) * 100) : 0}%` }} /></div>
                  </div>
                  <span className={styles.amount}>{formatNaira(s.totalKobo)}</span>
                </div>
              </li>
            ))}
          </ul>
        )}
      </Panel>
      <Panel title="Latest earnings">
        {d.recent.length === 0 ? (
          <p className={styles.muted}>Your latest payments will appear here.</p>
        ) : (
          <ul className={styles.list}>
            {d.recent.map((e) => (
              <li key={e.id} className={styles.row}>
                <div className={styles.grow}>
                  <strong>{INCOME_LABEL[e.kind]}</strong>
                  <div className={styles.muted}>{e.note ?? ""} {new Date(e.createdAt).toLocaleString([], { timeZone: "Africa/Lagos", day: "numeric", month: "short", hour: "2-digit", minute: "2-digit" })}</div>
                </div>
                <span className={styles.amount}>+{formatNaira(e.amountKobo)}</span>
              </li>
            ))}
          </ul>
        )}
      </Panel>
    </div>
  );
};
