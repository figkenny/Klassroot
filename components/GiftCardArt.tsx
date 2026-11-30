import type { ReactNode } from "react";
import { Gift, GraduationCap, KeyRound, Sparkles } from "lucide-react";
import { formatNaira } from "../helpers/formatNaira";
import styles from "./GiftCardArt.module.css";

interface GiftCardArtProps {
  amountKobo: number;
  code?: string;
  recipientName?: string | null;
  message?: string | null;
  footer?: string;
  badge?: ReactNode;
  dim?: boolean;
  className?: string;
}

// The Klassroot gift card: used as a live preview while buying and for every voucher the member owns.
export const GiftCardArt = ({ amountKobo, code, recipientName, message, footer, badge, dim, className }: GiftCardArtProps) => (
  <div className={`${styles.card} ${dim ? styles.dim : ""} ${className ?? ""}`}>
    <span className={`${styles.ring} ${styles.ringA}`} aria-hidden="true" />
    <span className={`${styles.ring} ${styles.ringB}`} aria-hidden="true" />
    <span className={`${styles.spark} ${styles.sparkA}`} aria-hidden="true" />
    <span className={`${styles.spark} ${styles.sparkB}`} aria-hidden="true" />
    <span className={`${styles.spark} ${styles.sparkC}`} aria-hidden="true" />

    <div className={styles.top}>
      <div className={styles.brand}>
        <span className={styles.logo}><GraduationCap size={22} /></span>
        <span className={styles.brandName}>
          <span className={styles.brandTitle}>Klassroot</span>
          <span className={styles.brandSub}>Gift card</span>
        </span>
      </div>
      <div className={styles.badgeSlot}>
        {badge ?? (
          <span className={styles.chip}><Gift size={13} /> A gift for you</span>
        )}
      </div>
    </div>

    <div className={styles.middle}>
      <span className={styles.amountLabel}><Sparkles size={11} /> Worth</span>
      <span className={styles.amount}>{formatNaira(amountKobo)}</span>
      {recipientName ? <span className={styles.for}>For {recipientName}</span> : null}
      {message ? <p className={styles.message}>“{message}”</p> : null}
    </div>

    <div className={styles.bottom}>
      <div className={styles.codeBox}>
        <KeyRound size={18} className={styles.codeIcon} />
        <span className={`${styles.code} ${code ? "" : styles.codePlaceholder}`}>{code ?? "KLAS-XXXX-XXXX-XXXX"}</span>
      </div>
      {footer ? <span className={styles.foot}>{footer}</span> : null}
    </div>
  </div>
);
