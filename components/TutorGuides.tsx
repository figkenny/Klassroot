import { useEffect } from "react";
import { useQuery } from "@tanstack/react-query";
import { BookOpenCheck, ChevronRight, ClipboardCheck, GraduationCap, Lightbulb, Smartphone } from "lucide-react";
import { Panel } from "./Panel";
import { Skeleton } from "./Skeleton";
import { getTutorGuides } from "../endpoints/tutor/guides_GET.schema";
import styles from "./TutorGuides.module.css";

const ICONS: Record<string, typeof GraduationCap> = { "create-class": GraduationCap, "create-lesson": BookOpenCheck, "create-assessment": ClipboardCheck };

// Teaching guides for verified tutors. The server only sends them to tutors who can teach.
export const TutorGuides = () => {
  const q = useQuery({ queryKey: ["tutor", "guides"], queryFn: getTutorGuides, staleTime: 60 * 60 * 1000 });
  // opened from a link ending in #tutor-guides (e.g. the announcement email): scroll here once the guides have loaded
  useEffect(() => {
    if (q.data && typeof window !== "undefined" && window.location.hash === "#tutor-guides") {
      document.getElementById("tutor-guides")?.scrollIntoView({ behavior: "smooth", block: "start" });
    }
  }, [q.data]);
  if (q.error) return null;
  return (
    <Panel title="Tutor guides" icon={Lightbulb} tone="gold" description="Step-by-step help, with what you should see on your screen at each step. Tap a guide to open it.">
      {!q.data ? (
        <Skeleton style={{ height: 120 }} />
      ) : (
        <div className={styles.list}>
          {q.data.guides.map((g) => {
            const Icon = ICONS[g.id] ?? Lightbulb;
            return (
              <details key={g.id} id={`guide-${g.id}`} className={styles.guide}>
                <summary>
                  <span className={styles.guideIcon}><Icon size={18} /></span>
                  <span>
                    <span className={styles.guideTitle}>{g.title}</span>
                    <span className={styles.guideSummary}>{g.summary} · {g.steps.length} steps</span>
                  </span>
                  <ChevronRight size={18} className={styles.chev} />
                </summary>
                <ol className={styles.steps}>
                  {g.steps.map((s, i) => (
                    <li key={s.title} className={styles.step}>
                      <span className={styles.num}>{i + 1}</span>
                      <div className={styles.stepBody}>
                        <p className={styles.stepTitle}>{s.title}</p>
                        <p className={styles.text}>{s.body}</p>
                        {s.screen.length > 0 && (
                          <div className={styles.screen}>
                            <div className={styles.screenHead}><Smartphone size={13} /> On your screen</div>
                            <ul>{s.screen.map((line) => <li key={line}>{line}</li>)}</ul>
                          </div>
                        )}
                        {s.tip && <div className={styles.tip}><b>Tip:</b> {s.tip}</div>}
                      </div>
                    </li>
                  ))}
                </ol>
              </details>
            );
          })}
        </div>
      )}
    </Panel>
  );
};
