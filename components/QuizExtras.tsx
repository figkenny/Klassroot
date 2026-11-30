import { useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import { Button } from "./Button";
import { Input } from "./Input";
import { Skeleton } from "./Skeleton";
import { Textarea } from "./Textarea";
import { stageLabel } from "../helpers/quizRules";
import type { QuizCompetition } from "../endpoints/quiz/list_GET.schema";
import { getQuizStandings } from "../endpoints/quiz/standings_GET.schema";
import { getAdminQuizQuestions } from "../endpoints/admin/quiz_questions_GET.schema";
import { postAdminQuiz } from "../endpoints/admin/quiz_POST.schema";
import styles from "./QuizArena.module.css";

export const Standings = ({ id }: { id: number }) => {
  const [open, setOpen] = useState(false);
  // no timer: opening the panel (or Hide, then Live standings again) loads the latest scores
  const q = useQuery({ queryKey: ["quiz", "standings", id], queryFn: () => getQuizStandings(id), enabled: open, retry: false });
  return (
    <div className={styles.stack}>
      <Button variant="outline" size="sm" onClick={() => setOpen(!open)}>{open ? "Hide standings" : "Live standings"}</Button>
      {open && q.isFetching && !q.data && <Skeleton style={{ height: 80 }} />}
      {open && q.error && <p className={styles.muted}>{(q.error as Error).message}</p>}
      {open && q.data && (
        <div className={styles.stack}>
          <p className={styles.muted}>{q.data.stage ? stageLabel[q.data.stage] : "No one has played yet"}</p>
          {q.data.rows.map((r) => (
            <div key={r.rank} className={styles.win}>
              <span><span className={styles.pos}>#{r.rank}</span> {r.name}{r.groupNo ? ` · Group ${r.groupNo}` : ""}</span>
              <strong>{r.finished ? `${r.score} pts · ${((r.timeMs ?? 0) / 1000).toFixed(0)}s` : "playing…"}</strong>
            </div>
          ))}
        </div>
      )}
    </div>
  );
};

const lineOf = (q: { question: string; options: string[]; correctIndex: number }) => `${q.question} | ${q.options.join(" | ")} | ${q.correctIndex + 1}`;

const Questions = ({ id }: { id: number }) => {
  const qc = useQueryClient();
  const list = useQuery({ queryKey: ["quiz", "questions", id], queryFn: () => getAdminQuizQuestions(id) });
  const [editing, setEditing] = useState<number | null>(null);
  const [text, setText] = useState("");
  const run = useMutation({
    mutationFn: postAdminQuiz,
    onSuccess: (r) => { toast.success(r.message); setEditing(null); qc.invalidateQueries({ queryKey: ["quiz"] }); },
    onError: (e: Error) => toast.error(e.message),
  });
  if (!list.data) return <Skeleton style={{ height: 80 }} />;
  if (list.data.questions.length === 0) return <p className={styles.muted}>No questions yet.</p>;
  return (
    <div className={styles.stack}>
      {list.data.questions.map((q) => (
        <div key={q.id} className={styles.q}>
          <strong>{stageLabel[q.stage]}: {q.question}</strong>
          {editing === q.id ? (
            <>
              <Textarea value={text} onChange={(e) => setText(e.target.value)} rows={3} />
              <div className={styles.row}>
                <Button size="sm" disabled={run.isPending} onClick={() => run.mutate({ action: "update_question", questionId: q.id, line: text })}>Save</Button>
                <Button size="sm" variant="outline" onClick={() => setEditing(null)}>Cancel</Button>
              </div>
            </>
          ) : (
            <>
              <p className={styles.muted}>{q.options.map((o, i) => `${i + 1}. ${o}${i === q.correctIndex ? " ✓" : ""}`).join("  ")}</p>
              {q.locked ? <p className={styles.muted}>Locked: students have played this round.</p> : (
                <div className={styles.row}>
                  <Button size="sm" variant="outline" onClick={() => { setEditing(q.id); setText(lineOf(q)); }}>Edit</Button>
                  <Button size="sm" variant="destructive" disabled={run.isPending} onClick={() => run.mutate({ action: "delete_question", questionId: q.id })}>Delete</Button>
                </div>
              )}
            </>
          )}
        </div>
      ))}
    </div>
  );
};

const Settings = ({ c }: { c: QuizCompetition }) => {
  const qc = useQueryClient();
  const [f, setF] = useState({ secs: String(c.secondsPerRound), group: String(c.groupSize), adv: String(c.advancePerState), quarter: String(c.quarterAdvance), semi: String(c.semiAdvance) });
  const save = useMutation({
    mutationFn: () => postAdminQuiz({ action: "update_settings", competitionId: c.id, secondsPerRound: Number(f.secs), groupSize: Number(f.group), advancePerState: Number(f.adv), quarterAdvance: Number(f.quarter), semiAdvance: Number(f.semi) }),
    onSuccess: (r) => { toast.success(r.message); qc.invalidateQueries({ queryKey: ["quiz"] }); },
    onError: (e: Error) => toast.error(e.message),
  });
  const field = (label: string, k: keyof typeof f) => (
    <label className={styles.stack}>
      <span className={styles.muted}>{label}</span>
      <Input type="number" value={f[k]} onChange={(e) => setF({ ...f, [k]: e.target.value })} />
    </label>
  );
  return (
    <div className={styles.stack}>
      <div className={styles.row}>{field("Seconds per round", "secs")}</div>
      {c.format !== "knockout" && (
        <>
          <div className={styles.row}>{field("Students per group", "group")}{field("Advance per group", "adv")}</div>
          <div className={styles.row}>{field("Quarter-final → semi", "quarter")}{field("Semi-final → final", "semi")}</div>
        </>
      )}
      <Button size="sm" disabled={save.isPending} onClick={() => save.mutate()}>Save settings</Button>
    </div>
  );
};

export const QuizAdminTools = ({ c }: { c: QuizCompetition }) => {
  const [tab, setTab] = useState<"none" | "questions" | "settings">("none");
  return (
    <div className={styles.stack}>
      <div className={styles.row}>
        <Button size="sm" variant="outline" onClick={() => setTab(tab === "questions" ? "none" : "questions")}>Manage questions</Button>
        {(c.stage === "registration" || c.stage === "enrolment_closed") && <Button size="sm" variant="outline" onClick={() => setTab(tab === "settings" ? "none" : "settings")}>Settings</Button>}
      </div>
      {tab === "questions" && <Questions id={c.id} />}
      {tab === "settings" && <Settings c={c} />}
    </div>
  );
};