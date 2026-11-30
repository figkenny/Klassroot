import { Sparkles, Trophy, Zap } from "lucide-react";
import { formatNaira } from "../helpers/formatNaira";
import type { QuizCompetition } from "../endpoints/quiz/list_GET.schema";
import styles from "./QuizBanner.module.css";

// Promotional banner for the Quiz Arena home. Shows live numbers from the competition that is open for entry.
export const QuizBanner = ({ open, joined }: { open?: QuizCompetition; joined: boolean }) => {
  const go = () => document.getElementById(`quiz-${open?.id}`)?.scrollIntoView({ behavior: "smooth", block: "start" });
  return (
    <section className={styles.banner} aria-label="Quiz competition">
      <Trophy className={styles.trophy} size={72} />
      <span className={styles.tag}><Sparkles size={14} /> Klassroot Quiz Arena</span>
      <h2 className={styles.headline}>Think fast. <span className={styles.gold}>Win big.</span></h2>
      <p className={styles.sub}>
        Your brain is your biggest asset, so put it to work. Battle students across Nigeria in a knockout quiz, climb from your group to the
        quarter-finals, semi-finals and the grand final, and take real cash straight into your wallet.
      </p>
      {open ? (
        <div className={styles.stats}>
          <span className={styles.stat}>Prize pool now<b>{formatNaira(open.poolKobo)}</b></span>
          <span className={styles.stat}>1st place<b>{formatNaira(open.firstKobo)}</b></span>
          <span className={styles.stat}>Entry<b>{open.sponsored ? "Free" : formatNaira(open.entryFeeKobo)}</b></span>
          <span className={styles.stat}>Students in<b>{open.entryCount}</b></span>
        </div>
      ) : null}
      <div className={styles.steps}>
        <span>1 · Enter</span><span>2 · Play your group</span><span>3 · Reach the final</span><span>4 · Get paid</span>
      </div>
      {open && !joined ? (
        <button className={styles.cta} onClick={go}><Zap size={18} /> Join now and claim your seat</button>
      ) : null}
      <p className={styles.fine} style={{ display: "inline-flex", alignItems: "center", justifyContent: "center", gap: 8, flexWrap: "wrap" }}>
        {open?.sponsored && open.sponsorLogoUrl && (
          <img src={open.sponsorLogoUrl} alt="" width={32} height={32} style={{ objectFit: "cover", borderRadius: 8, border: "1px solid rgba(255,255,255,0.5)", background: "#fff" }} />
        )}
        {open?.sponsored && open.sponsorName
          ? `Sponsored by ${open.sponsorName}: free to enter, with prizes paid to the top 10 finishers.`
          : "Every entry grows the prize pool. 60% of all entry fees is paid out to the top 10 finishers. Play smart and only enter what you can afford."}
      </p>
    </section>
  );
};