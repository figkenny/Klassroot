import { useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { CheckCircle2, XCircle } from "lucide-react";
import { toast } from "sonner";
import { Badge } from "./Badge";
import { Button } from "./Button";
import { Skeleton } from "./Skeleton";
import { getDueReviews } from "../endpoints/study/review_GET.schema";
import { postReviewAnswer, type OutputType as AnswerOut } from "../endpoints/study/review_answer_POST.schema";
import styles from "./Study.module.css";

const when = (iso: string | null) => (iso ? new Date(iso).toLocaleString([], { day: "numeric", month: "short", hour: "numeric", minute: "2-digit" }) : "");

// "Review questions": the questions the learner missed, brought back after longer and longer gaps until they are answered
// correctly. Answers are only shown after the learner submits each one.
export const StudyReview = ({ courseId }: { courseId?: number }) => {
  const qc = useQueryClient();
  const q = useQuery({ queryKey: ["study", "review", courseId ?? 0], queryFn: () => getDueReviews(courseId) });
  const [i, setI] = useState<number | null>(null); // null = not in a session
  const [cards, setCards] = useState<NonNullable<typeof q.data>["cards"]>([]);
  const [choice, setChoice] = useState<number | null>(null);
  const [fb, setFb] = useState<AnswerOut | null>(null);
  const [right, setRight] = useState(0);

  const answer = useMutation({
    mutationFn: postReviewAnswer,
    onSuccess: (r) => {
      setFb(r);
      if (r.correct) setRight((n) => n + 1);
    },
    onError: (e: Error) => toast.error(e.message),
  });
  const finish = () => {
    setI(null);
    setFb(null);
    setChoice(null);
    qc.invalidateQueries({ queryKey: ["study"] });
  };

  if (!q.data) return <Skeleton style={{ height: 120 }} />;
  const s = q.data.stats;

  if (i !== null && cards[i]) {
    const c = cards[i];
    return (
      <div className={styles.card}>
        <div className={styles.between}>
          <strong className={styles.title}>Review question {i + 1} of {cards.length}</strong>
          <Badge variant="outline">{c.courseTitle}</Badge>
        </div>
        <span className={`${styles.muted} ${styles.small}`}>From the lesson: {c.lessonTitle}</span>
        <p className={styles.q}>{c.question}</p>
        <div className={styles.stack}>
          {c.options.map((o, k) => {
            const picked = choice === k;
            const cls = fb ? (picked && fb.correct ? styles.optOk : picked ? styles.optBad : fb.correctIndex === k ? styles.optOk : "") : "";
            return (
              <Button key={k} variant={picked && !fb ? "primary" : "outline"} className={`${styles.opt} ${cls}`} disabled={fb !== null} onClick={() => setChoice(k)}>
                {String.fromCharCode(65 + k)}. {o}
              </Button>
            );
          })}
        </div>
        {!fb && (
          <Button disabled={choice === null || answer.isPending} onClick={() => choice !== null && answer.mutate({ cardId: c.cardId, choice })}>
            {answer.isPending ? "Checking…" : "Check my answer"}
          </Button>
        )}
        {fb && (
          <>
            <div className={`${styles.fb} ${fb.correct ? styles.fbOk : styles.fbBad}`} role="status">
              <strong>{fb.correct ? <><CheckCircle2 size={16} /> Correct!</> : <><XCircle size={16} /> Not quite</>}</strong>
              {!fb.correct && <span>The correct answer is <b>{String.fromCharCode(65 + fb.correctIndex)}. {fb.correctText}</b>.</span>}
              {fb.explanation && <span>{fb.explanation}</span>}
              <span className={styles.muted}>
                {fb.mastered ? "You've mastered this question. It won't come back." : fb.correct ? `It comes back on ${when(fb.nextDueAt)}.` : `You'll see it again in about 10 minutes (${when(fb.nextDueAt)}).`}
              </span>
            </div>
            {i + 1 < cards.length ? (
              <Button onClick={() => { setI(i + 1); setChoice(null); setFb(null); }}>Next question</Button>
            ) : (
              <Button onClick={finish}>Finish: {right} of {cards.length} right</Button>
            )}
          </>
        )}
      </div>
    );
  }

  return (
    <div className={styles.card}>
      <strong className={styles.title}>Review questions</strong>
      <div className={styles.stats}>
        <div className={styles.stat}><b>{s.due}</b><span>Due now</span></div>
        <div className={styles.stat}><b>{s.upcoming}</b><span>Coming up</span></div>
        <div className={styles.stat}><b>{s.mastered}</b><span>Mastered</span></div>
        <div className={styles.stat}><b>{s.total}</b><span>Saved in all</span></div>
      </div>
      {s.total > 0 && <div className={styles.bar}><span style={{ width: `${Math.round((s.mastered * 100) / s.total)}%` }} /></div>}
      {s.due > 0 ? (
        <Button onClick={() => { setCards(q.data.cards); setI(0); setRight(0); setChoice(null); setFb(null); }}>Start review ({Math.min(s.due, q.data.cards.length)} question{q.data.cards.length === 1 ? "" : "s"})</Button>
      ) : s.total === 0 ? (
        <p className={styles.muted}>Nothing to review yet. When you miss a question in a lesson quiz, it is saved here and comes back after 1 day, then after longer gaps, until you answer it correctly.</p>
      ) : (
        <p className={styles.muted}>Nothing is due right now.{s.nextDueAt ? ` Your next question is due ${when(s.nextDueAt)}.` : ""}</p>
      )}
    </div>
  );
};