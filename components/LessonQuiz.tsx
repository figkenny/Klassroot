import { useEffect, useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { CheckCircle2, XCircle } from "lucide-react";
import { toast } from "sonner";
import { Badge } from "./Badge";
import { Button } from "./Button";
import { Skeleton } from "./Skeleton";
import { postQuizStart, type OutputType as StartOut } from "../endpoints/study/quiz_start_POST.schema";
import { postQuizAnswer, type OutputType as AnswerOut } from "../endpoints/study/quiz_answer_POST.schema";
import { getQuizAttempts } from "../endpoints/study/attempts_GET.schema";
import { getQuizAttempt } from "../endpoints/study/attempt_GET.schema";
import styles from "./Study.module.css";

// A short quiz on one lesson. After EACH answer the learner is told whether it was right, with a brief explanation (and the
// correct answer when they were wrong). The right answer is never sent to the phone before the learner has answered.
export const LessonQuiz = ({ courseId, lessonId, title, onClose }: { courseId: number; lessonId: number; title: string; onClose: () => void }) => {
  const qc = useQueryClient();
  const [run, setRun] = useState<StartOut | null>(null);
  const [idx, setIdx] = useState(0);
  const [choice, setChoice] = useState<number | null>(null);
  const [fb, setFb] = useState<AnswerOut | null>(null);
  const [result, setResult] = useState<{ score: number; total: number } | null>(null);
  const [error, setError] = useState<string | null>(null);

  const begin = () => {
    setRun(null);
    setIdx(0);
    setChoice(null);
    setFb(null);
    setResult(null);
    setError(null);
    postQuizStart({ courseId, lessonId }).then(setRun).catch((e: Error) => setError(e.message));
  };
  useEffect(begin, [courseId, lessonId]);

  const answer = useMutation({
    mutationFn: postQuizAnswer,
    onSuccess: (r) => {
      setFb(r);
      qc.invalidateQueries({ queryKey: ["study"] });
    },
    onError: (e: Error) => toast.error(e.message),
  });

  if (error) {
    return (
      <div className={styles.card}>
        <p className={styles.muted}>{error}</p>
        <Button variant="outline" onClick={onClose}>Close</Button>
      </div>
    );
  }
  if (!run) return <Skeleton style={{ height: 160 }} />;

  if (result) {
    return (
      <div className={styles.card}>
        <strong className={styles.title}>Quiz finished: {title}</strong>
        <p className={styles.q}>You got {result.score} of {result.total} right.</p>
        <div className={styles.bar}><span style={{ width: `${result.total ? Math.round((result.score * 100) / result.total) : 0}%` }} /></div>
        {result.score < result.total && (
          <p className={styles.muted}>
            The questions you missed are saved. They come back in <b>Review questions</b> after 1 day, then again after longer and longer gaps, until you answer them correctly.
          </p>
        )}
        <div className={styles.row}>
          <Button onClick={begin}>Retake the quiz</Button>
          <Button variant="outline" onClick={onClose}>Back to the lesson</Button>
        </div>
      </div>
    );
  }

  const q = run.questions[idx];
  if (!q) {
    return (
      <div className={styles.card}>
        <p className={styles.muted}>You have answered every question in this attempt.</p>
        <div className={styles.row}><Button onClick={begin}>Start again</Button><Button variant="outline" onClick={onClose}>Close</Button></div>
      </div>
    );
  }
  const number = run.answered + idx + 1;
  const locked = fb !== null;

  return (
    <div className={styles.card}>
      <div className={styles.between}>
        <strong className={styles.title}>Lesson quiz: {title}</strong>
        <Badge variant="outline">Question {number} of {run.total}</Badge>
      </div>
      <div className={styles.bar}><span style={{ width: `${Math.round(((number - 1) * 100) / run.total)}%` }} /></div>
      <p className={styles.q}>{q.question}</p>
      <div className={styles.stack}>
        {q.options.map((o, i) => {
          const picked = choice === i;
          const cls = locked ? (fb.correct && picked ? styles.optOk : !fb.correct && picked ? styles.optBad : fb.correctIndex === i ? styles.optOk : "") : "";
          return (
            <Button key={i} variant={picked && !locked ? "primary" : "outline"} className={`${styles.opt} ${cls}`} disabled={locked} onClick={() => setChoice(i)}>
              {String.fromCharCode(65 + i)}. {o}
            </Button>
          );
        })}
      </div>

      {!locked && (
        <Button disabled={choice === null || answer.isPending} onClick={() => choice !== null && answer.mutate({ attemptId: run.attemptId, questionId: q.id, choice })}>
          {answer.isPending ? "Checking…" : "Check my answer"}
        </Button>
      )}

      {fb && (
        <>
          <div className={`${styles.fb} ${fb.correct ? styles.fbOk : styles.fbBad}`} role="status">
            <strong>{fb.correct ? <><CheckCircle2 size={16} /> Correct!</> : <><XCircle size={16} /> Not quite</>}</strong>
            {!fb.correct && fb.correctText && <span>The correct answer is <b>{String.fromCharCode(65 + (fb.correctIndex ?? 0))}. {fb.correctText}</b>.</span>}
            {fb.explanation && <span>{fb.explanation}</span>}
          </div>
          {fb.finished ? (
            <Button onClick={() => setResult({ score: fb.score ?? 0, total: fb.total })}>See my result</Button>
          ) : (
            <Button onClick={() => { setIdx(idx + 1); setChoice(null); setFb(null); }}>Next question</Button>
          )}
        </>
      )}
    </div>
  );
};

// Every attempt at one lesson's quiz, kept separate, with the latest and the best one marked.
export const QuizAttempts = ({ courseId, lessonId }: { courseId: number; lessonId: number }) => {
  const q = useQuery({ queryKey: ["study", "attempts", courseId, lessonId], queryFn: () => getQuizAttempts(courseId, lessonId) });
  const [open, setOpen] = useState<number | null>(null);
  const detail = useQuery({ queryKey: ["study", "attempt", open], queryFn: () => getQuizAttempt(open as number), enabled: open !== null });
  const done = (q.data?.attempts ?? []).filter((a) => a.submittedAt);
  if (!q.data || done.length === 0) return null;
  return (
    <div className={styles.stack}>
      <strong>Your quiz results</strong>
      {done.map((a, i) => (
        <div key={a.id}>
          <div className={styles.line}>
            <div className={styles.lineMain}>
              <span>Attempt {done.length - i} · {a.score} of {a.total}</span>
              <span className={`${styles.muted} ${styles.small}`}>{new Date(a.submittedAt as string).toLocaleString([], { day: "numeric", month: "short", hour: "numeric", minute: "2-digit" })}</span>
            </div>
            <div className={styles.side}>
              <span className={styles.row}>
                {a.isLatest && <Badge variant="secondary">Latest</Badge>}
                {a.isBest && <Badge variant="success">Best</Badge>}
              </span>
              <Button size="sm" variant="ghost" onClick={() => setOpen(open === a.id ? null : a.id)}>{open === a.id ? "Hide" : "Details"}</Button>
            </div>
          </div>
          {open === a.id && (
            <div className={styles.stack}>
              {!detail.data ? <Skeleton style={{ height: 60 }} /> : detail.data.answers.map((x) => (
                <div key={x.id} className={`${styles.fb} ${x.correct ? styles.fbOk : styles.fbBad}`}>
                  <strong>{x.questionText}</strong>
                  <span>You answered: {x.chosenText} {x.correct ? "✓" : "✗"}</span>
                  {!x.correct && <span>Correct answer: {x.correctText}</span>}
                  {x.explanation && <span className={styles.muted}>{x.explanation}</span>}
                </div>
              ))}
            </div>
          )}
        </div>
      ))}
    </div>
  );
};