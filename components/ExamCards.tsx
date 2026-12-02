import { useState, type ReactNode } from "react";
import { ChevronRight, Lock } from "lucide-react";
import type { PqBody } from "../helpers/pastQuestions";
import type { OutputType as Overview } from "../endpoints/pq/overview_GET.schema";
import styles from "./ExamCards.module.css";

// One bold card per exam. If a logo file named /_cdn/static/exam-<key>.png is added to the site it shows on the card;
// without it the card shows the big exam name only.
export const EXAMS: { key: PqBody; short: string; full: string; blurb: string }[] = [
  { key: "waec", short: "WAEC", full: "West African Examinations Council · WASSCE", blurb: "Senior school certificate past questions" },
  { key: "neco", short: "NECO", full: "National Examinations Council · SSCE", blurb: "Senior school certificate past questions" },
  { key: "jamb", short: "JAMB", full: "Joint Admissions and Matriculation Board · UTME", blurb: "CBT practice and full mock exams" },
  { key: "post_utme", short: "POST-UTME", full: "University screening exams", blurb: "School-by-school screening practice" },
];

const Logo = ({ k }: { k: PqBody }) => {
  const [ok, setOk] = useState(true);
  if (!ok) return null;
  return <img className={styles.logo} src={`/_cdn/static/exam-${k}.png`} alt="" onError={() => setOk(false)} />;
};

export const ExamCards = ({ data, locked, onPick, under }: { data: Overview; locked: boolean; onPick: (b: PqBody) => void; under?: ReactNode }) => (
  <div className={styles.grid}>
    {EXAMS.map((e) => {
      const cat = data.catalog.find((c) => c.body === e.key);
      const subjects = cat?.subjects.length ?? 0;
      const questions = cat?.subjects.reduce((n, s) => n + s.count, 0) ?? 0;
      return (
        <div key={e.key} className={styles.cell}>
        <button type="button" className={`${styles.card} ${styles[e.key]}`} disabled={locked} onClick={() => onPick(e.key)} aria-label={`${e.short} past questions`}>
          <span className={styles.shapes} aria-hidden="true" />
          <span className={styles.top}>
            <Logo k={e.key} />
            {locked && <span className={styles.lock}><Lock size={14} /> Subscribe to open</span>}
          </span>
          <span className={styles.name}>{e.short}</span>
          <span className={styles.full}>{e.full}</span>
          <span className={styles.foot}>
            <span className={styles.stats}>{subjects} subject{subjects === 1 ? "" : "s"} · {questions} questions</span>
            {!locked && <span className={styles.go}>Open <ChevronRight size={16} /></span>}
          </span>
          <span className={styles.blurb}>{e.blurb}</span>
        </button>
        {under}
        </div>
      );
    })}
  </div>
);
