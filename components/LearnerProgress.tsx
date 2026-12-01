import { useQuery } from "@tanstack/react-query";
import { Award, CheckCircle2, Circle } from "lucide-react";
import { Badge } from "./Badge";
import { Skeleton } from "./Skeleton";
import { getCourseProgress } from "../endpoints/study/progress_GET.schema";
import styles from "./Study.module.css";

// A simple progress view for one course: lessons finished, quiz results, review questions due, and progress toward
// the learning outcomes the tutor listed.
export const LearnerProgress = ({ courseId }: { courseId: number }) => {
  const q = useQuery({ queryKey: ["study", "progress", courseId], queryFn: () => getCourseProgress(courseId) });
  if (!q.data) return <Skeleton style={{ height: 140 }} />;
  const p = q.data;
  const pct = p.lessonsTotal ? Math.round((p.lessonsDone * 100) / p.lessonsTotal) : 0;
  return (
    <div className={styles.card}>
      <div className={styles.between}>
        <strong className={styles.title}>Your progress</strong>
        <span>{p.lessonsDone}/{p.lessonsTotal} lessons</span>
      </div>
      <div className={styles.bar}><span style={{ width: `${pct}%` }} /></div>
      <div className={styles.stats}>
        <div className={styles.stat}><b>{pct}%</b><span>Lessons done</span></div>
        <div className={styles.stat}><b>{p.lessons.filter((l) => l.quizQuestions > 0 && l.attempts > 0).length}/{p.lessons.filter((l) => l.quizQuestions > 0).length}</b><span>Quizzes taken</span></div>
        <div className={styles.stat}><b>{p.review.due}</b><span>Review due</span></div>
        <div className={styles.stat}><b>{p.exam.passed ? "Passed" : p.exam.attempts > 0 ? `${p.exam.bestScore}%` : "-"}</b><span>Exam</span></div>
      </div>

      <strong>Lessons and quiz results</strong>
      <div>
        {p.lessons.map((l) => (
          <div key={l.lessonId} className={styles.line}>
            <div className={styles.lineMain}>
              <span>{l.completed ? <CheckCircle2 size={14} color="var(--success)" /> : <Circle size={14} />} {l.title}</span>
              <span className={`${styles.muted} ${styles.small}`}>
                {l.quizQuestions === 0 ? "No quiz for this lesson" : l.attempts === 0 ? `Quiz: ${l.quizQuestions} questions, not taken yet` : `Quiz taken ${l.attempts} time${l.attempts === 1 ? "" : "s"}`}
              </span>
            </div>
            {l.latest && l.best && (
              <div className={styles.side}>
                <span className={styles.small}>Latest {l.latest.score}/{l.latest.total}</span>
                <Badge variant="success">Best {l.best.score}/{l.best.total}</Badge>
              </div>
            )}
          </div>
        ))}
      </div>

      {p.outcomes.length > 0 && (
        <>
          <strong>Progress toward the course outcomes</strong>
          {p.outcomes.map((o) => (
            <div key={o.id} className={styles.stack}>
              <div className={styles.between}>
                <span>{o.text}</span>
                {o.achieved ? <Badge variant="success">Achieved</Badge> : o.linked === 0 ? <Badge variant="outline">Not linked to lessons</Badge> : <span className={styles.small}>{o.completed}/{o.linked} lessons</span>}
              </div>
              {o.linked > 0 && <div className={styles.bar}><span style={{ width: `${o.percent}%` }} /></div>}
            </div>
          ))}
          <p className={`${styles.muted} ${styles.small}`}>An outcome counts as achieved when its linked lessons are finished and their quizzes passed (70% or more).</p>
        </>
      )}
      {p.exam.certificateCode && <span className={styles.row}><Award size={16} /> Certificate earned</span>}
    </div>
  );
};