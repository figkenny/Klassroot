import { useEffect } from "react";
import { useLocation } from "react-router-dom";
import { History, Landmark, PlusCircle, Send } from "lucide-react";
import { Badge } from "./Badge";
import { Button } from "./Button";
import { Panel } from "./Panel";
import { Skeleton } from "./Skeleton";
import { BalanceCard } from "./BalanceCard";
import { AddFundsPanel } from "./AddFundsPanel";
import { SendMoneyPanel } from "./SendMoneyPanel";
import { WithdrawForm } from "./WithdrawForm";
import { AltWithdrawForm } from "./AltWithdrawForm";
import { useWorkerHistory } from "../helpers/useWorkerHistory";
import { formatNaira } from "../helpers/formatNaira";
import styles from "./WorkerView.module.css";

const statusVariant = { pending: "warning", approved: "success", rejected: "destructive", paid: "success" } as const;

const jumpTo = (id: string) => document.getElementById(`wallet-${id}`)?.scrollIntoView({ behavior: "smooth", block: "start" });

// The Wallet tab, shared by every member account: balance, add funds, send money, withdraw and withdrawal history.
export const WalletTab = () => {
  const history = useWorkerHistory();
  const { hash } = useLocation();

  // arriving from the home strip (…?tab=wallet#send or #withdraw) scrolls straight to that form
  useEffect(() => {
    const id = hash.slice(1);
    if (!["add-funds", "send", "withdraw"].includes(id)) return;
    const t = setTimeout(() => jumpTo(id), 400);
    return () => clearTimeout(t);
  }, [hash]);

  return (
    <div className={styles.stack}>
      <BalanceCard />
      <div className={styles.quick}>
        <Button size="sm" variant="secondary" onClick={() => jumpTo("add-funds")}><PlusCircle size={16} /> Add funds</Button>
        <Button size="sm" variant="secondary" onClick={() => jumpTo("send")}><Send size={16} /> Send</Button>
        <Button size="sm" variant="secondary" onClick={() => jumpTo("withdraw")}><Landmark size={16} /> Withdraw</Button>
      </div>
      <div id="wallet-add-funds" className={styles.anchor}><AddFundsPanel /></div>
      <div id="wallet-send" className={styles.anchor}><SendMoneyPanel /></div>
      <div id="wallet-withdraw" className={styles.anchor}>
        <WithdrawForm />
        <AltWithdrawForm />
      </div>

      <Panel title="Withdrawal history" icon={History} tone="brand">
        {!history.data ? (
          <Skeleton style={{ height: 80 }} />
        ) : history.data.withdrawals.length === 0 ? (
          <p className={styles.muted}>No withdrawals yet.</p>
        ) : (
          <ul className={styles.rows}>
            {history.data.withdrawals.map((w) => (
              <li key={w.id} className={styles.row}>
                <div>
                  <div className={styles.strong}>{formatNaira(w.amountKobo)}</div>
                  <div className={styles.muted}>{w.bankName} · {w.accountNumber}{w.feeKobo > 0 ? ` · you receive ${formatNaira(w.amountKobo - w.feeKobo)} after the ${formatNaira(w.feeKobo)} fee` : ""}</div>
                </div>
                <Badge variant={statusVariant[w.status]}>{w.status}</Badge>
              </li>
            ))}
          </ul>
        )}
      </Panel>
    </div>
  );
};
