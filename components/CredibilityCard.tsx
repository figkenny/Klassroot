import { BookOpenCheck, Gift, GraduationCap, Medal, MessagesSquare, ShieldCheck, Sparkles, Trophy } from "lucide-react";
import { CREDIBILITY_LEVELS } from "../helpers/kpRules";
import styles from "./CredibilityCard.module.css";

type Props = {
  score: number;
  level: string | null;
  next: { name: string; needed: number } | null;
  hasSale: boolean;
};

const n = (x: number) => x.toLocaleString("en-NG");
const TONE: Record<string, string> = { Bronze: styles.bronze, Silver: styles.silver, Gold: styles.gold };

// Your Klassroot credibility: a badge level, how far to the next one, and what builds it.
export const CredibilityCard = ({ score, level, next, hasSale }: Props) => {
  const floor = [...CREDIBILITY_LEVELS].reverse().find((l) => score >= l.from)?.from ?? 0;
  const target = CREDIBILITY_LEVELS.find((l) => score < l.from)?.from ?? floor;
  const pct = next && target > floor ? Math.max(2, Math.min(100, Math.round(((score - floor) / (target - floor)) * 100))) : 100;
  const tone = level ? TONE[level] : styles.none;

  return (
    <section className={styles.card} aria-label="Your Klassroot credibility">
      <div className={styles.top}>
        <div className={`${styles.medal} ${tone}`}>{level === "Gold" ? <Trophy size={34} /> : level ? <Medal size={34} /> : <ShieldCheck size={34} />}</div>
        <div className={styles.head}>
          <span className={styles.eyebrow}>Klassroot credibility</span>
          <span className={styles.level}>{level ? `${level} member` : "Getting started"}</span>
          <span className={styles.scoreLine}><b>{n(score)}</b> credibility points</span>
        </div>
      </div>

      <div className={styles.progress}>
        <div className={styles.progressTop}>
          <span>{next ? `${n(next.needed)} points to ${next.name}` : "You have reached the top level"}</span>
          <span>{pct}%</span>
        </div>
        <div className={styles.track} role="progressbar" aria-valuenow={pct} aria-valuemin={0} aria-valuemax={100}>
          <div className={styles.fill} style={{ width: `${pct}%` }} />
        </div>
      </div>

      <div className={styles.ladder}>
        {CREDIBILITY_LEVELS.map((l) => {
          const reached = score >= l.from;
          return (
            <div key={l.name} className={`${styles.tier} ${reached ? styles.tierOn : ""}`}>
              <span className={`${styles.tierIcon} ${TONE[l.name]}`}>{l.name === "Gold" ? <Trophy size={18} /> : <Medal size={18} />}</span>
              <span className={styles.tierName}>{l.name}</span>
              <span className={styles.tierFrom}>{reached ? "Reached" : `${n(l.from)} pts`}</span>
            </div>
          );
        })}
      </div>

      <span className={`${styles.today} ${hasSale ? "" : styles.todayNo}`}>
        <Sparkles size={13} />
        {hasSale ? "Paid sale today: 60% spendable points, 40% credibility" : "No paid sale yet today: your activity builds credibility"}
      </span>

      <ul className={styles.ways}>
        <li className={styles.way}>
          <GraduationCap size={18} />
          <div><b>Learn on free courses and classes</b><span>Everything you earn there goes straight to your credibility.</span></div>
        </li>
        <li className={styles.way}>
          <BookOpenCheck size={18} />
          <div><b>Keep showing up every day</b><span>Lessons, quizzes, exams and past questions all count. More than others means a bigger share.</span></div>
        </li>
        <li className={styles.way}>
          <MessagesSquare size={18} />
          <div><b>Chat and join groups</b><span>Real conversations earn credibility, up to 20 points a day. Reach Gold to create your own groups.</span></div>
        </li>
        <li className={styles.way}>
          <Gift size={18} />
          <div><b>Quiet days work for you</b><span>When there is no paid sale, the whole day&apos;s share-out becomes credibility.</span></div>
        </li>
      </ul>

      <p className={styles.foot}>
        Your badge is shown on your profile so students, parents and other members can trust you. Credibility is never spent or lost.
      </p>
    </section>
  );
};
