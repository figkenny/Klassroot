import { useEffect, useRef, useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { CheckCircle2, ChevronLeft, ChevronRight, Clock, Lock, PlayCircle, RotateCcw, Send, XCircle } from "lucide-react";
import { toast } from "sonner";
import { Badge } from "./Badge";
import { Button } from "./Button";
import { Skeleton } from "./Skeleton";
import { getClassAssessment, type OutputType as Assessment } from "../endpoints/class/assessment_GET.schema";
import { postAssessmentStart } from "../endpoints/class/assessment_start_POST.schema";
import { postAssessmentSubmit } from "../endpoints/class/assessment_submit_POST.schema";
import { postAssessmentReset } from "../endpoints/class/assessment_reset_POST.schema";
import { percentOf } from "../helpers/classroomLessons";
import styles from "./Classroom.module.css";

const LETTERS = ["A", "B", "C", "D", "E"];
const mmss = (s: number) => `${Math.floor(s / 60)}:${String(s % 60).padStart(2, "0")}`;

const storeKey = (postId: number) => `klassroot-exam-${postId}`;
const loadDraft = (postId: number): Record<string, number> => {
  try {
    const raw = sessionStorage.getItem(storeKey(postId));
    return raw ? (JSON.parse(raw) as Record<string, number>) : {};
  } catch {
    return {};
  }
};
const saveDraft = (postId: number, a: Record<string, number>) => {
  try {
    sessionStorage.setItem(storeKey(postId), JSON.stringify(a));
  } catch {
    // the exam still works without it
  }
};
const clearDraft = (postId: number) => {
  try {
    sessionStorage.removeItem(storeKey(postId));
  } catch {
    // ignore
  }
};

// The exam runner: one question at a time, a question palette, a countdown, and automatic marking on submit.
const Runner = ({ data, onDone }: { data: Assessment; onDone: () => void }) => {
  const questions = data.questions ?? [];
  const [answers, setAnswers] = useState<Record<string, number>>(() => loadDraft(data.postId));
  const [idx, setIdx] = useState(0);
  const endAt = useRef(data.secondsLeft === null ? null : Date.now() + data.secondsLeft * 1000);
  const [left, setLeft] = useState<number | null>(data.secondsLeft);
  const sent = useRef(false);

  const submit = useMutation({
    mutationFn: () => postAssessmentSubmit({ postId: data.postId, answers }),
    onSuccess: (r) => {
      clearDraft(data.postId);
      toast.success(r.late ? "Time was up before your answers arrived, so they could not be marked." : `Submitted. You scored ${r.score}/${r.total} (${r.percent}%)`);
      onDone();
    },
    onError: (e: Error) => {
      sent.current = false;
      toast.error(e.message);
    },
  });

  // countdown; when it reaches zero the exam is handed in automatically
  useEffect(() => {
    if (endAt.current === null) return;
    const t = setInterval(() => {
      const s = Math.max(0, Math.round(((endAt.current as number) - Date.now()) / 1000));
      setLeft(s);
      if (s === 0 && !sent.current) {
        sent.current = true;
        toast.info("Time is up. Submitting your answers…");
        submit.mutate();
      }
    }, 1000);
    return () => clearInterval(t);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // a refresh would not lose the answers
  useEffect(() => saveDraft(data.postId, answers), [answers, data.postId]);
  useEffect(() => {
    const warn = (e: BeforeUnloadEvent) => {
      e.preventDefault();
      e.returnValue = "";
    };
    window.addEventListener("beforeunload", warn);
    return () => window.removeEventListener("beforeunload", warn);
  }, []);

  if (questions.length === 0) return <p className={styles.muted}>This exam has no questions.</p>;
  const q = questions[idx];
  const answered = questions.filter((x) => answers[String(x.id)] !== undefined).length;

  const hand = () => {
    const missing = questions.length - answered;
    const msg = missing > 0 ? `You have ${missing} unanswered question${missing === 1 ? "" : "s"}. Submit anyway?` : "Submit your answers now? You cannot change them afterwards.";
    if (window.confirm(msg)) {
      sent.current = true;
      submit.mutate();
    }
  };

  return (
    <div className={styles.exam}>
      <div className={styles.examBar}>
        <strong>{data.title}</strong>
        <span>{answered}/{questions.length} answered</span>
        {left !== null && <span className={`${styles.timer} ${left <= 60 ? styles.timerLow : ""}`}><Clock size={16} style={{ verticalAlign: "-2px" }} /> {mmss(left)}</span>}
      </div>

      <div className={styles.examBody}>
        <div className={styles.card}>
          <span className={styles.muted}>Question {idx + 1} of {questions.length} · {q.marks} mark{q.marks === 1 ? "" : "s"}</span>
          <div className={styles.question}>{q.question}</div>
          {q.options.map((o, i) => (
            <button
              key={i}
              type="button"
              className={`${styles.choice} ${answers[String(q.id)] === i ? styles.choiceOn : ""}`}
              onClick={() => setAnswers((a) => ({ ...a, [String(q.id)]: i }))}
            >
              <span className={styles.letter}>{LETTERS[i]}</span>
              <span>{o}</span>
            </button>
          ))}
          <div className={styles.row}>
            <Button variant="outline" size="sm" disabled={idx === 0} onClick={() => setIdx(idx - 1)}><ChevronLeft size={14} /> Previous</Button>
            <Button variant="outline" size="sm" disabled={idx === questions.length - 1} onClick={() => setIdx(idx + 1)}>Next <ChevronRight size={14} /></Button>
            {answers[String(q.id)] !== undefined && (
              <Button variant="ghost" size="sm" onClick={() => setAnswers((a) => { const n = { ...a }; delete n[String(q.id)]; return n; })}>Clear answer</Button>
            )}
          </div>
        </div>

        <div className={styles.card}>
          <strong>Questions</strong>
          <div className={styles.palette}>
            {questions.map((x, i) => (
              <button
                key={x.id}
                type="button"
                aria-label={`Question ${i + 1}${answers[String(x.id)] !== undefined ? ", answered" : ""}`}
                className={`${styles.pal} ${answers[String(x.id)] !== undefined ? styles.palDone : ""} ${i === idx ? styles.palNow : ""}`}
                onClick={() => setIdx(i)}
              >
                {i + 1}
              </button>
            ))}
          </div>
          <Button disabled={submit.isPending} onClick={hand}><Send size={14} /> {submit.isPending ? "Marking…" : "Submit"}</Button>
        </div>
      </div>
    </div>
  );
};

// Everything about one classroom exam: a student starts it, takes it and sees the result; a tutor sees the marking
// guide (correct answers) and every student's result. Students never receive the correct answers.
export const ClassroomExam = ({ postId, onChanged }: { postId: number; onChanged?: () => void }) => {
  const qc = useQueryClient();
  const key = ["classes", "assessment", postId];
  const q = useQuery({ queryKey: key, queryFn: () => getClassAssessment(postId) });
  const refresh = () => {
    qc.invalidateQueries({ queryKey: ["classes", "assessment", postId] });
    qc.invalidateQueries({ queryKey: ["classes", "board"] });
    onChanged?.();
  };
  const start = useMutation({
    mutationFn: () => postAssessmentStart({ postId }),
    onSuccess: refresh,
    onError: (e: Error) => toast.error(e.message),
  });
  const reset = useMutation({
    mutationFn: postAssessmentReset,
    onSuccess: () => {
      toast.success("The student can take it again");
      refresh();
    },
    onError: (e: Error) => toast.error(e.message),
  });

  if (!q.data) return q.error ? <p className={styles.muted}>{(q.error as Error).message}</p> : <Skeleton style={{ height: 120 }} />;
  const d = q.data;
  const meta = `${d.questionCount} question${d.questionCount === 1 ? "" : "s"} · ${d.totalMarks} mark${d.totalMarks === 1 ? "" : "s"} · ${d.timeLimitMinutes ? `${d.timeLimitMinutes} minutes` : "no time limit"}`;

  // ── tutor: marking guide + results ──
  if (d.role === "tutor") {
    return (
      <div className={styles.wrap}>
        <div className={styles.guide}>
          <span className={styles.tutorOnly}>Marking guide · only you can see this</span>
          <span className={styles.muted}>{meta}. Students are marked automatically against these answers. Each student sees the correct answers and your reasons only after they submit. Your private notes are never shown.</span>
          <ol style={{ margin: 0, paddingLeft: "1.25rem", display: "flex", flexDirection: "column", gap: "var(--spacing-3)" }}>
            {(d.guide ?? []).map((g) => (
              <li key={g.id}>
                <div className={styles.strong}>{g.question} <span className={styles.muted}>({g.marks} mark{g.marks === 1 ? "" : "s"})</span></div>
                <ul style={{ margin: "4px 0 0", paddingLeft: "1.1rem" }}>
                  {g.options.map((o, i) => (
                    <li key={i} className={i === g.correctIndex ? styles.right : undefined}>
                      {LETTERS[i]}. {o} {i === g.correctIndex && "✓ correct"}
                    </li>
                  ))}
                </ul>
                {g.note && <div className={styles.muted}>Note: {g.note}</div>}
                {g.explanation && <div className={styles.muted}>Reason shown to students: {g.explanation}</div>}
              </li>
            ))}
          </ol>
        </div>

        <div className={styles.card}>
          <strong>Results ({(d.attempts ?? []).filter((a) => a.status === "submitted").length} submitted)</strong>
          {(d.attempts ?? []).length === 0 ? (
            <p className={styles.muted}>No student has started yet.</p>
          ) : (
            <div style={{ overflowX: "auto" }}>
              <table className={styles.table}>
                <thead><tr><th>Student</th><th>Score</th><th>%</th><th>Status</th><th /></tr></thead>
                <tbody>
                  {(d.attempts ?? []).map((a) => (
                    <tr key={a.attemptId}>
                      <td>{a.studentName}</td>
                      <td>{a.status === "submitted" ? `${a.score}/${a.total}` : "-"}</td>
                      <td>{a.percent === null ? "-" : `${a.percent}%`}</td>
                      <td>{a.status === "submitted" ? "Submitted" : "Writing"}</td>
                      <td>
                        <Button size="sm" variant="ghost" disabled={reset.isPending} onClick={() => window.confirm(`Let ${a.studentName} take this again? Their result is removed.`) && reset.mutate({ attemptId: a.attemptId })}>
                          <RotateCcw size={13} /> Allow retake
                        </Button>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </div>
      </div>
    );
  }

  // ── student ──
  if (d.status === "in_progress") return <Runner data={d} onDone={refresh} />;

  if (d.status === "submitted" && d.result) {
    const r = d.result;
    return (
      <div className={styles.wrap}>
        <div className={styles.score}>
          <span>Your result</span>
          <span className={styles.scoreNum}>{r.score}/{r.total}</span>
          <span>{percentOf(r.score, r.total)}% · submitted {new Date(r.submittedAt).toLocaleString([], { day: "numeric", month: "short", hour: "numeric", minute: "2-digit" })}</span>
        </div>
        <ul className={styles.review}>
          {r.items.map((it, i) => (
            <li key={it.id} className={`${styles.rev} ${it.correct ? styles.revOk : styles.revBad}`}>
              <span className={styles.row}>
                {it.correct ? <CheckCircle2 size={16} color="var(--success, #12a150)" /> : <XCircle size={16} color="#e5484d" />}
                <strong>{i + 1}. {it.question}</strong>
              </span>
              <span className={styles.muted}>
                {it.chosen === null ? "You did not answer this one." : `Your answer: ${LETTERS[it.chosen]}. ${it.options[it.chosen] ?? ""}`}
                {" · "}{it.correct ? `${it.marks} mark${it.marks === 1 ? "" : "s"}` : "0 marks"}
              </span>
              <span className={it.correct ? styles.muted : styles.strong}>
                Correct answer: {LETTERS[it.correctIndex]}. {it.options[it.correctIndex] ?? ""}
              </span>
              {it.explanation && <span className={styles.muted}>Why: {it.explanation}</span>}
            </li>
          ))}
        </ul>
        <p className={styles.muted}>Ask in the comments if you want a question explained.</p>
      </div>
    );
  }

  if (d.lockedReason) {
    return (
      <div className={styles.card}>
        <strong><Lock size={16} style={{ verticalAlign: "-3px" }} /> Locked</strong>
        <span className={styles.muted}>{d.lockedReason} The order is lesson, then classwork, then test, then homework. Open the lesson to read it, then come back here.</span>
        <div>
          <Button disabled><PlayCircle size={16} /> Start</Button>
        </div>
      </div>
    );
  }

  return (
    <div className={styles.card}>
      <strong>Computer-based {d.kind === "test" ? "test" : d.kind === "homework" ? "homework" : "classwork"}</strong>
      <span className={styles.muted}>{meta}. It is marked as soon as you submit and you see your score straight away. You can take it once.</span>
      {d.timeLimitMinutes ? <span className={styles.muted}>The clock starts when you press Start and does not stop if you leave.</span> : null}
      <div>
        <Button disabled={start.isPending} onClick={() => window.confirm(d.timeLimitMinutes ? `Start now? You will have ${d.timeLimitMinutes} minutes.` : "Start now?") && start.mutate()}>
          <PlayCircle size={16} /> {start.isPending ? "Starting…" : "Start"}
        </Button>
      </div>
    </div>
  );
};

export const ExamStatusBadge = ({ a }: { a: { myStatus?: string; myScore?: number; myTotal?: number; submissions?: number; lockedReason?: string } }) => {
  if (a.myStatus === "not_started" && a.lockedReason) return <Badge variant="secondary">Locked</Badge>;
  if (a.submissions !== undefined) return <Badge variant="secondary">{a.submissions} submitted</Badge>;
  if (a.myStatus === "submitted") return <Badge variant="success">Done {a.myScore}/{a.myTotal} · {percentOf(a.myScore ?? 0, a.myTotal ?? 0)}%</Badge>;
  if (a.myStatus === "in_progress") return <Badge variant="warning">In progress</Badge>;
  return <Badge variant="warning">Not attempted</Badge>;
};
