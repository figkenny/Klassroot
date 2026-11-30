import { useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { ArrowLeft } from "lucide-react";
import { Button } from "./Button";
import { Input } from "./Input";
import { Panel } from "./Panel";
import { Skeleton } from "./Skeleton";
import { useDebounce } from "../helpers/useDebounce";
import { formatNaira } from "../helpers/formatNaira";
import { INCOME_KINDS, INCOME_LABEL, type IncomeKind } from "../helpers/incomeRules";
import { MOVED_KEYS, SPEND_KEY_OF, SPEND_LABEL } from "../helpers/spendRules";
import { getAdminMoneyUsers } from "../endpoints/admin/money_users_GET.schema";
import { getAdminMoneyUser } from "../endpoints/admin/money_user_GET.schema";
import styles from "./AdminMemberMoney.module.css";

const isIncome = (k: string): k is IncomeKind => (INCOME_KINDS as readonly string[]).includes(k);
const kindLabel = (k: string) => (isIncome(k) ? INCOME_LABEL[k] : SPEND_KEY_OF[k] ? SPEND_LABEL[SPEND_KEY_OF[k]] : k);
const when = (iso: string) => new Date(iso).toLocaleString([], { timeZone: "Africa/Lagos", day: "numeric", month: "short", year: "numeric", hour: "2-digit", minute: "2-digit" });

const Detail = ({ userId, onBack }: { userId: number; onBack: () => void }) => {
  const q = useQuery({ queryKey: ["admin", "money-user", userId], queryFn: () => getAdminMoneyUser(userId) });
  if (q.error && !q.data) return <p className={styles.muted}>{(q.error as Error).message}</p>;
  if (!q.data) return <Skeleton style={{ height: 200 }} />;
  const { user, byKind, entries } = q.data;

  const income = byKind.filter((b) => isIncome(b.kind)).sort((a, b) => b.totalKobo - a.totalKobo);
  const spend = new Map<string, number>();
  for (const b of byKind) {
    const key = SPEND_KEY_OF[b.kind];
    if (key) spend.set(key, (spend.get(key) ?? 0) - b.totalKobo);
  }
  const spendRows = [...spend.entries()].filter(([, v]) => v > 0).sort((a, b) => b[1] - a[1]);
  const spentRows = spendRows.filter(([k]) => !MOVED_KEYS.includes(k as never));
  const movedRows = spendRows.filter(([k]) => MOVED_KEYS.includes(k as never));
  const totalIncome = income.reduce((a, b) => a + b.totalKobo, 0);
  const totalSpent = spentRows.reduce((a, [, v]) => a + v, 0);
  const totalMoved = movedRows.reduce((a, [, v]) => a + v, 0);

  return (
    <div className={styles.wrap}>
      <div className={styles.search}>
        <Button size="sm" variant="outline" onClick={onBack}><ArrowLeft size={14} /> All members</Button>
      </div>
      <div>
        <strong>{user.name}</strong>
        <div className={styles.muted}>{user.email}</div>
      </div>
      <div className={styles.stats}>
        <div className={styles.stat}><span className={styles.muted}>Income</span><b className={styles.in}>{formatNaira(totalIncome)}</b></div>
        <div className={styles.stat}><span className={styles.muted}>Spent</span><b className={styles.out}>{formatNaira(totalSpent)}</b></div>
        <div className={styles.stat}><span className={styles.muted}>Moved out (bank / transfers)</span><b>{formatNaira(totalMoved)}</b></div>
      </div>
      <div className={styles.cols}>
        <Panel title="Income by source">
          {income.length === 0 ? <p className={styles.muted}>No income yet.</p> : (
            <ul className={styles.list}>
              {income.map((i) => <li key={i.kind} className={styles.row}><span>{kindLabel(i.kind)}</span><span className={styles.in}>{formatNaira(i.totalKobo)}</span></li>)}
            </ul>
          )}
        </Panel>
        <Panel title="Spending by category" description="Refunds netted off">
          {spendRows.length === 0 ? <p className={styles.muted}>No spending yet.</p> : (
            <ul className={styles.list}>
              {spendRows.map(([k, v]) => <li key={k} className={styles.row}><span>{SPEND_LABEL[k as keyof typeof SPEND_LABEL]}</span><span className={styles.out}>{formatNaira(v)}</span></li>)}
            </ul>
          )}
        </Panel>
      </div>
      <Panel title="Every money entry" description="Latest 100, with what each was for">
        {entries.length === 0 ? <p className={styles.muted}>Nothing yet.</p> : (
          <ul className={styles.list}>
            {entries.map((e) => (
              <li key={e.id} className={styles.row}>
                <div className={styles.grow}>
                  <strong>{kindLabel(e.kind)}</strong>
                  <div className={styles.muted}>{e.note ?? "—"} · {when(e.createdAt)}</div>
                </div>
                <span className={e.amountKobo >= 0 ? styles.in : styles.out}>{e.amountKobo >= 0 ? "+" : "-"}{formatNaira(Math.abs(e.amountKobo))}</span>
              </li>
            ))}
          </ul>
        )}
      </Panel>
    </div>
  );
};

// Admin: every member's income and spending, and what each payment was for.
export const AdminMemberMoney = () => {
  const [text, setText] = useState("");
  const [page, setPage] = useState(0);
  const [openId, setOpenId] = useState<number | null>(null);
  const q = useDebounce(text, 350);
  const list = useQuery({ queryKey: ["admin", "money-users", q, page], queryFn: () => getAdminMoneyUsers({ q: q || undefined, page }), enabled: openId === null });

  if (openId !== null) return <Detail userId={openId} onBack={() => setOpenId(null)} />;

  return (
    <div className={styles.wrap}>
      <Input placeholder="Search by name or email" value={text} onChange={(e) => { setText(e.target.value); setPage(0); }} />
      {list.isLoading && <Skeleton style={{ height: 160 }} />}
      {list.error && <p className={styles.muted}>{(list.error as Error).message}</p>}
      {list.data && list.data.users.length === 0 && <p className={styles.muted}>No members with money activity match.</p>}
      <ul className={styles.list}>
        {list.data?.users.map((u) => (
          <li key={u.userId}>
            <button type="button" className={`${styles.row} ${styles.pick}`} onClick={() => setOpenId(u.userId)}>
              <div className={styles.grow}>
                <strong>{u.name}</strong>
                <div className={styles.muted}>{u.email}</div>
              </div>
              <div>
                <div className={styles.in}>In {formatNaira(u.incomeKobo)}</div>
                <div className={styles.out}>Out {formatNaira(u.spentKobo)}</div>
              </div>
            </button>
          </li>
        ))}
      </ul>
      {list.data && (page > 0 || list.data.hasMore) && (
        <div className={styles.pager}>
          <Button size="sm" variant="outline" disabled={page === 0} onClick={() => setPage((p) => p - 1)}>Previous</Button>
          <Button size="sm" variant="outline" disabled={!list.data.hasMore} onClick={() => setPage((p) => p + 1)}>Next</Button>
        </div>
      )}
    </div>
  );
};
