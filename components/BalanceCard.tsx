import { Wallet } from "lucide-react";
import { useMe } from "../helpers/useMe";
import { formatNaira } from "../helpers/formatNaira";
import styles from "./BalanceCard.module.css";

// The big balance card at the top of the wallet.
export const BalanceCard = () => {
  const { data: me } = useMe();
  return (
    <section className={styles.card} aria-label="Your balance">
      <div className={styles.label}>
        <Wallet size={18} strokeWidth={2.75} />
        <span>AVAILABLE BALANCE</span>
      </div>
      <div className={styles.amount}>{formatNaira(me?.balanceKobo ?? 0)}</div>
      <p className={styles.hint}>Spend it on classes, courses, the Quiz Arena and Past Questions, or send it to another member.</p>
      <div className={styles.withdrawable}>
        <span className={styles.wLabel}>WITHDRAWABLE</span>
        <span className={styles.wAmount}>{formatNaira(me?.withdrawableKobo ?? 0)}</span>
        <span className={styles.wHint}>Money you earned. This is the part you can withdraw to your bank.</span>
      </div>
    </section>
  );
};
