import { useEffect, useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import { Button } from "./Button";
import { Input } from "./Input";
import { Skeleton } from "./Skeleton";
import { Textarea } from "./Textarea";
import { getCourseExtrasApi } from "../endpoints/course/extras_GET.schema";
import { postCourseExtras } from "../endpoints/course/extras_POST.schema";
import styles from "./Study.module.css";

type Q = { id?: number; question: string; options: string[]; correctIndex: number; explanation: string };
type Outcome = { id?: number; text: string; lessonIds: number[] };
type LessonQ = { id: number; title: string; questions: Q[] };
const blank = (): Q => ({ question: "", options: ["", "", "", ""], correctIndex: 0, explanation: "" });

// What a tutor adds to their own course: estimated time, requirements, learning outcomes (linked to the lessons that teach
// them) and a short quiz on each lesson. Everything is written by the tutor; nothing is generated.
export const CourseExtrasEditor = ({ courseId, onDone }: { courseId: number; onDone: () => void }) => {
  const qc = useQueryClient();
  const q = useQuery({ queryKey: ["courses", "extras", courseId], queryFn: () => getCourseExtrasApi(courseId) });
  const [minutes, setMinutes] = useState("");
  const [req, setReq] = useState("");
  const [outcomes, setOutcomes] = useState<Outcome[]>([]);
  const [lessons, setLessons] = useState<LessonQ[]>([]);

  useEffect(() => {
    const d = q.data;
    if (!d) return;
    setMinutes(d.estimatedMinutes === null ? "" : String(d.estimatedMinutes));
    setReq(d.requirements);
    setOutcomes(d.outcomes);
    setLessons(d.lessons.map((l) => ({ id: l.id, title: l.title, questions: l.questions })));
  }, [q.data]);

  const save = useMutation({
    mutationFn: () =>
      postCourseExtras({
        courseId,
        estimatedMinutes: minutes.trim() === "" ? null : Math.max(1, Math.round(Number(minutes))),
        requirements: req,
        outcomes: outcomes.filter((o) => o.text.trim()),
        quizzes: lessons.map((l) => ({ lessonId: l.id, questions: l.questions })),
      }),
    onSuccess: () => {
      toast.success("Course details saved.");
      qc.invalidateQueries({ queryKey: ["courses"] });
      qc.invalidateQueries({ queryKey: ["study"] });
      onDone();
    },
    onError: (e: Error) => toast.error(e.name === "ZodError" ? "Please complete every quiz question: the question, all four options, which one is correct, and a short explanation." : e.message),
  });

  if (!q.data) return q.error ? <p className={styles.muted}>{(q.error as Error).message}</p> : <Skeleton style={{ height: 200 }} />;

  const setQ = (li: number, qi: number, patch: Partial<Q>) =>
    setLessons((ls) => ls.map((l, i) => (i !== li ? l : { ...l, questions: l.questions.map((x, j) => (j === qi ? { ...x, ...patch } : x)) })));

  return (
    <div className={styles.stack}>
      <div className={styles.unverified}>These details appear on your course page as <b>provided by the tutor</b>. Write only what is true and what your lessons really teach.</div>
      <div className={styles.row}>
        <label className={styles.field} style={{ maxWidth: 220 }}>
          <span className={styles.label}>Estimated time to finish (minutes)</span>
          <Input type="number" min={1} inputMode="numeric" value={minutes} onChange={(e) => setMinutes(e.target.value)} />
        </label>
      </div>
      <label className={styles.field}>
        <span className={styles.label}>Requirements (what learners should have or know first)</span>
        <Textarea rows={2} maxLength={1000} value={req} onChange={(e) => setReq(e.target.value)} />
      </label>

      <div className={styles.block}>
        <strong>What learners will be able to do (learning outcomes)</strong>
        <span className={`${styles.muted} ${styles.small}`}>Tick the lessons that teach each outcome. Learners see their progress toward each outcome from those lessons.</span>
        {outcomes.map((o, i) => (
          <div key={i} className={styles.block}>
            <div className={styles.optRow}>
              <span>{i + 1}.</span>
              <Input maxLength={200} placeholder="e.g. Add and subtract fractions" value={o.text} onChange={(e) => setOutcomes(outcomes.map((x, j) => (j === i ? { ...x, text: e.target.value } : x)))} />
              <Button size="sm" variant="ghost" onClick={() => setOutcomes(outcomes.filter((_, j) => j !== i))}>Remove</Button>
            </div>
            <div className={styles.checks}>
              {lessons.map((l) => (
                <label key={l.id} className={styles.check}>
                  <input
                    type="checkbox"
                    checked={o.lessonIds.includes(l.id)}
                    onChange={(e) => setOutcomes(outcomes.map((x, j) => (j !== i ? x : { ...x, lessonIds: e.target.checked ? [...x.lessonIds, l.id] : x.lessonIds.filter((id) => id !== l.id) })))}
                  />
                  {l.title}
                </label>
              ))}
            </div>
          </div>
        ))}
        {outcomes.length < 12 && <Button size="sm" variant="outline" onClick={() => setOutcomes([...outcomes, { text: "", lessonIds: [] }])}>Add an outcome</Button>}
      </div>

      {lessons.map((l, li) => (
        <div key={l.id} className={styles.block}>
          <strong>Quiz for lesson: {l.title}</strong>
          <span className={`${styles.muted} ${styles.small}`}>Short questions on this lesson's content. Learners are offered the quiz after they finish the lesson and see your explanation after each answer.</span>
          {l.questions.map((x, qi) => (
            <div key={qi} className={styles.block}>
              <Input maxLength={400} placeholder={`Question ${qi + 1}`} value={x.question} onChange={(e) => setQ(li, qi, { question: e.target.value })} />
              {x.options.map((o, oi) => (
                <div key={oi} className={styles.optRow}>
                  <input type="radio" name={`c-${l.id}-${qi}`} checked={x.correctIndex === oi} onChange={() => setQ(li, qi, { correctIndex: oi })} aria-label={`Option ${oi + 1} is correct`} />
                  <Input maxLength={200} placeholder={`Option ${String.fromCharCode(65 + oi)}`} value={o} onChange={(e) => setQ(li, qi, { options: x.options.map((y, k) => (k === oi ? e.target.value : y)) })} />
                </div>
              ))}
              <Textarea rows={2} maxLength={500} placeholder="Short explanation shown after the learner answers" value={x.explanation} onChange={(e) => setQ(li, qi, { explanation: e.target.value })} />
              <div><Button size="sm" variant="ghost" onClick={() => setLessons((ls) => ls.map((y, i) => (i !== li ? y : { ...y, questions: y.questions.filter((_, j) => j !== qi) })))}>Remove this question</Button></div>
            </div>
          ))}
          {l.questions.length < 20 && <Button size="sm" variant="outline" onClick={() => setLessons((ls) => ls.map((y, i) => (i !== li ? y : { ...y, questions: [...y.questions, blank()] })))}>Add a question</Button>}
        </div>
      ))}

      <div className={styles.row}>
        <Button disabled={save.isPending} onClick={() => save.mutate()}>{save.isPending ? "Saving…" : "Save course details and quizzes"}</Button>
        <Button variant="outline" onClick={onDone}>Close</Button>
      </div>
    </div>
  );
};