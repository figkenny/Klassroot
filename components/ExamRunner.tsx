import { useEffect, useRef, useState } from "react";
import { Link } from "react-router-dom";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import { BackLink } from "./BackLink";
import { Button } from "./Button";
import { Skeleton } from "./Skeleton";
import { postExamStart, type OutputType as StartData } from "../endpoints/course/exam_start_POST.schema";
import { postExamSubmit, type OutputType as ResultData } from "../endpoints/course/exam_submit_POST.schema";
import styles from "./CoursesView.module.css";

const mmss = (ms: number) => {
  const s = Math.max(0, Math.ceil(ms / 1000));
  return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, "0")}`;
};

export const ExamRunner = ({ courseId, onClose }: { courseId: number; onClose: () => void }) => {
  const qc = useQueryClient();
  const [exam, setExam] = useState<StartData | null>(null);
  const [answers, setAnswers] = useState<Record<number, number>>({});
  const [result, setResult] = useState<ResultData | null>(null);
  const [left, setLeft] = useState(0);
  const startedRef = useRef(false);
  const submittedRef = useRef(false);

  const start = useMutation({
    mutationFn: postExamStart,
    onSuccess: (d) => {
      setExam(d);
      setLeft(new Date(d.endsAt).getTime() - Date.now());
    },
    onError: (e: Error) => {
      toast.error(e.message);
      onClose();
    },
  });
  const submit = useMutation({
    mutationFn: postExamSubmit,
    onSuccess: (r) => {
      setResult(r);
      qc.invalidateQueries({ queryKey: ["courses"] });
    },
    onError: (e: Error) => toast.error(e.message),
  });

  useEffect(() => {
    if (startedRef.current) return;
    startedRef.current = true;
    start.mutate({ courseId });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const send = () => {
    if (!exam || submittedRef.current) return;
    submittedRef.current = true;
    submit.mutate({
      attemptId: exam.attemptId,
      answers: Object.entries(answers).map(([questionId, choice]) => ({ questionId: Number(questionId), choice })),
    });
  };

  // countdown, and automatic submit when the time runs out
  useEffect(() => {
    if (!exam || result) return;
    const t = setInterval(() => {
      const remaining = new Date(exam.endsAt).getTime() - Date.now();
      setLeft(remaining);
      if (remaining <= 0) {
        clearInterval(t);
        send();
      }
    }, 1000);
    return () => clearInterval(t);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [exam, result, answers]);

  if (result) {
    return (
      <div className={`${styles.card} ${styles.result}`}>
        <span className={`${styles.score} ${result.passed ? styles.pass : styles.fail}`}>{result.scorePercent}%</span>
        <strong>{result.passed ? "You passed!" : result.timedOut ? "Time ran out" : "Not passed this time"}</strong>
        <p className={styles.muted}>
          Pass mark: {result.passMark}%.{" "}
          {result.passed ? "Your certificate has been issued." : `Attempts left: ${result.attemptsLeft}.`}
        </p>
        <div className={styles.actions}>
          {result.passed && result.certificateCode && (
            <Button asChild><Link to={`/certificate/${result.certificateCode}`}>View certificate</Link></Button>
          )}
          <BackLink onClick={onClose} tone="green">Back to course</BackLink>
        </div>
      </div>
    );
  }
  if (!exam) return <Skeleton style={{ height: 160 }} />;

  const answered = Object.keys(answers).length;
  return (
    <div className={styles.wrap}>
      <span className={`${styles.timer} ${left < 60_000 ? styles.timerLow : ""}`}>⏱ {mmss(left)}</span>
      {exam.questions.map((q, i) => (
        <div key={q.id} className={styles.question}>
          <strong>{i + 1}. {q.question}</strong>
          {(Array.isArray(q.options) ? q.options : []).map((o, idx) => (
            <label key={idx} className={`${styles.option} ${answers[q.id] === idx ? styles.optionOn : ""}`}>
              <input
                type="radio"
                name={`q${q.id}`}
                checked={answers[q.id] === idx}
                onChange={() => setAnswers((a) => ({ ...a, [q.id]: idx }))}
              />
              <span>{o}</span>
            </label>
          ))}
        </div>
      ))}
      <p className={styles.muted}>{answered} of {exam.questions.length} answered. Unanswered questions score zero.</p>
      <Button disabled={submit.isPending} onClick={() => window.confirm("Submit your exam now? You can't change answers afterwards.") && send()}>
        {submit.isPending ? "Marking…" : "Submit exam"}
      </Button>
    </div>
  );
};