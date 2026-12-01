import { useEffect, useRef, useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { ArrowLeft, ArrowRight, Flag } from "lucide-react";
import { toast } from "sonner";
import { Badge } from "./Badge";
import { Button } from "./Button";
import { Panel } from "./Panel";
import { Skeleton } from "./Skeleton";
import { bodyLabel, formatClock } from "../helpers/pastQuestions";
import type { PqAttemptView } from "../helpers/pqTypes";
import { getPqAttempt } from "../endpoints/pq/attempt_GET.schema";
import { postPqSave } from "../endpoints/pq/save_POST.schema";
import { postPqSubmit } from "../endpoints/pq/submit_POST.schema";
import styles from "./PastQuestions.module.css";

const LETTERS = ["A", "B", "C", "D", "E"];

// The exam screen: one question at a time, a question map, a countdown when timed, and answers saved as you go.
const Exam = ({ attempt, onClose }: { attempt: PqAttemptView; onClose: () => void }) => {
  const qc = useQueryClient();
  const n = attempt.questions.length;
  const [answers, setAnswers] = useState<(number | null)[]>(() => attempt.questions.map((_, i) => attempt.answers[i] ?? null));
  const [flags, setFlags] = useState<Record<number, boolean>>({});
  const [index, setIndex] = useState(0);
  const deadline = useRef(attempt.secondsLeft === null ? null : Date.now() + attempt.secondsLeft * 1000);
  const [left, setLeft] = useState<number | null>(attempt.secondsLeft);
  const answersRef = useRef(answers);
  answersRef.current = answers;
  const sent = useRef(false);

  const submit = useMutation({
    mutationFn: () => postPqSubmit({ id: attempt.id, answers: answersRef.current }),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ["pq"] });
    },
    onError: (e: Error) => {
      sent.current = false;
      toast.error(e.message);
    },
  });
  const finish = () => {
    if (sent.current) return;
    sent.current = true;
    submit.mutate();
  };

  // countdown
  useEffect(() => {
    if (deadline.current === null) return;
    const t = setInterval(() => {
      const s = Math.max(0, Math.ceil(((deadline.current ?? 0) - Date.now()) / 1000));
      setLeft(s);
      if (s <= 0) {
        clearInterval(t);
        if (!sent.current) {
          sent.current = true;
          submit.mutate();
        }
      }
    }, 1000);
    return () => clearInterval(t);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // save a moment after the last change, so a lost connection or closed tab keeps your answers
  const first = useRef(true);
  useEffect(() => {
    if (first.current) {
      first.current = false;
      return;
    }
    const t = setTimeout(() => {
      postPqSave({ id: attempt.id, answers }).catch(() => undefined);
    }, 1500);
    return () => clearTimeout(t);
  }, [answers, attempt.id]);

  const q = attempt.questions[index];
  const answered = answers.filter((a) => a !== null).length;
  const pick = (o: number) => setAnswers((a) => a.map((x, i) => (i === index ? (x === o ? null : o) : x)));

  return (
    <div className={styles.col}>
      <div className={styles.bar}>
        <div>
          <div className={styles.strong}>{bodyLabel(attempt.body)} · {attempt.mode === "mock" ? "Mock exam" : "Practice"}</div>
          <div className={styles.muted}>{answered} of {n} answered</div>
        </div>
        {left !== null && <div className={`${styles.clock} ${left < 300 ? styles.clockLow : ""}`} aria-label="Time left">{formatClock(left)}</div>}
        <Button
          disabled={submit.isPending}
          onClick={() => {
            const open = n - answered;
            if (window.confirm(open > 0 ? `${open} question${open === 1 ? " is" : "s are"} not answered. Submit anyway?` : "Submit your answers?")) finish();
          }}
        >
          {submit.isPending ? "Submitting…" : "Submit"}
        </Button>
      </div>

      <Panel title={`Question ${index + 1} of ${n}`}>
        <div className={styles.col}>
          <div className={styles.row}>
            <Badge variant="secondary">{q.subject}</Badge>
            {q.year && <Badge variant="outline">{q.year}</Badge>}
          </div>
          <p className={styles.qText}>{q.question}</p>
          <div className={styles.options}>
            {q.options.map((o, i) => (
              <button key={i} type="button" className={`${styles.option} ${answers[index] === i ? styles.optionPicked : ""}`} onClick={() => pick(i)}>
                <span className={styles.letter}>{LETTERS[i]}</span>
                <span>{o}</span>
              </button>
            ))}
          </div>
          <div className={styles.between}>
            <Button variant="outline" disabled={index === 0} onClick={() => setIndex(index - 1)}><ArrowLeft size={16} /> Previous</Button>
            <Button variant="ghost" onClick={() => setFlags((f) => ({ ...f, [index]: !f[index] }))}>
              <Flag size={16} /> {flags[index] ? "Unflag" : "Flag for review"}
            </Button>
            <Button variant="outline" disabled={index === n - 1} onClick={() => setIndex(index + 1)}>Next <ArrowRight size={16} /></Button>
          </div>
        </div>
      </Panel>

      <Panel title="Question map">
        <div className={styles.nav}>
          {attempt.questions.map((_, i) => (
            <button
              key={i}
              type="button"
              aria-label={`Go to question ${i + 1}`}
              className={`${styles.navBtn} ${answers[i] !== null ? styles.navDone : ""} ${flags[i] ? styles.navFlag : ""} ${i === index ? styles.navNow : ""}`}
              onClick={() => setIndex(i)}
            >
              {i + 1}
            </button>
          ))}
        </div>
      </Panel>
      <div>
        <Button variant="ghost" onClick={onClose}>Leave for now (your answers are saved)</Button>
      </div>
    </div>
  );
};

// Score, subject breakdown, and each question with the right answer and the reason.
const Review = ({ attempt, onClose }: { attempt: PqAttemptView; onClose: () => void }) => {
  const [onlyWrong, setOnlyWrong] = useState(false);
  const s = attempt.score;
  const rows = attempt.questions.map((q, i) => ({ q, i, mine: attempt.answers[i] ?? null }));
  const shown = onlyWrong ? rows.filter((r) => r.mine !== r.q.correctIndex) : rows;

  return (
    <div className={styles.col}>
      <Panel title={`${bodyLabel(attempt.body)} · ${attempt.mode === "mock" ? "Mock exam" : "Practice"} result`}>
        {s && (
          <div className={styles.col}>
            <div>
              <span className={styles.score}>{s.correct}/{s.total}</span> <span className={styles.muted}>{s.percent}%</span>
            </div>
            {s.jambScore !== null && <p className={styles.strong}>JAMB style score: {s.jambScore} / 400</p>}
            <ul className={styles.list}>
              {s.bySubject.map((b) => (
                <li key={b.subject} className={styles.item}>
                  <span>{b.subject}</span>
                  <span className={styles.muted}>{b.correct}/{b.total} · {b.percent}%</span>
                </li>
              ))}
            </ul>
            <div className={styles.row}>
              <Button variant={onlyWrong ? "primary" : "outline"} onClick={() => setOnlyWrong(!onlyWrong)}>{onlyWrong ? "Showing wrong and skipped" : "Show only wrong and skipped"}</Button>
              <Button variant="ghost" onClick={onClose}>Back to Past Questions</Button>
            </div>
          </div>
        )}
      </Panel>

      {shown.length === 0 && <p className={styles.muted}>Nothing to show here. Every question was answered correctly.</p>}
      {shown.map(({ q, i, mine }) => (
        <div key={q.id} className={styles.card}>
          <div className={styles.row}>
            <Badge variant="secondary">Q{i + 1} · {q.subject}</Badge>
            {q.year && <Badge variant="outline">{q.year}</Badge>}
            <Badge variant={mine === q.correctIndex ? "success" : "destructive"}>{mine === null ? "Skipped" : mine === q.correctIndex ? "Correct" : "Wrong"}</Badge>
          </div>
          <p className={styles.qText}>{q.question}</p>
          <div className={styles.options}>
            {q.options.map((o, oi) => {
              const right = oi === q.correctIndex;
              const wrong = mine === oi && !right;
              return (
                <div key={oi} className={`${styles.option} ${right ? styles.optionRight : ""} ${wrong ? styles.optionWrong : ""}`}>
                  <span className={styles.letter}>{LETTERS[oi]}</span>
                  <span>{o}{right ? " ✓ correct answer" : wrong ? " ✗ your answer" : ""}</span>
                </div>
              );
            })}
          </div>
          {q.explanation ? <p className={styles.explain}><b>Why:</b> {q.explanation}</p> : <p className={styles.muted}>No explanation was added for this question.</p>}
        </div>
      ))}
    </div>
  );
};

// Opens one attempt: the exam while it is running, the review once it is done.
export const PqRunner = ({ id, onClose }: { id: number; onClose: () => void }) => {
  const q = useQuery({ queryKey: ["pq", "attempt", id], queryFn: () => getPqAttempt({ id }), staleTime: 0, gcTime: 0 });
  if (q.isError) {
    return (
      <Panel title="Past Questions">
        <p className={styles.muted}>{(q.error as Error).message}</p>
        <Button variant="outline" onClick={onClose}>Back</Button>
      </Panel>
    );
  }
  if (!q.data) return <Skeleton style={{ height: 240 }} />;
  return q.data.submitted ? <Review attempt={q.data} onClose={onClose} /> : <Exam key={q.data.id} attempt={q.data} onClose={onClose} />;
};
