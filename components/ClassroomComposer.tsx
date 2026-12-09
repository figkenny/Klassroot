import { useState } from "react";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { Plus, Send, Trash2 } from "lucide-react";
import { toast } from "sonner";
import { Button } from "./Button";
import { Input } from "./Input";
import { Textarea } from "./Textarea";
import { Skeleton } from "./Skeleton";
import { LESSON_KINDS, LESSON_LABEL, MAX_QUESTIONS, type LessonKind } from "../helpers/classroomLessons";
import type { LessonAttachment } from "../endpoints/class/lesson_GET.schema";
import { postClassPost } from "../endpoints/class/post_create_POST.schema";
import { postClassPostUpdate } from "../endpoints/class/post_update_POST.schema";
import { MAX_LESSON_CHARS } from "../helpers/lessonFormat";
import styles from "./Classroom.module.css";

export type Draft = {
  question: string;
  options: string[];
  correct: number;
  marks: string;
  note: string;
  explanation: string;
};

export type EditInit = {
  postId: number;
  kind: LessonKind;
  title: string;
  topic: string;
  body: string;
  attachments: LessonAttachment[];
  exam: { timeLimitMinutes: number | null; questions: Draft[] } | null;
  examLocked: boolean;
};

type Props = {
  classId: number;
  defaultSubject?: string;
  subjects?: string[];
  topics?: string[];
  edit?: EditInit;
  onDone: () => void;
  onCancel: () => void;
};

const blankQuestion = (): Draft => ({
  question: "",
  options: ["", "", "", ""],
  correct: 0,
  marks: "1",
  note: "",
  explanation: "",
});

const kinds = LESSON_KINDS.filter((kind) => kind !== "other");

export const ClassroomComposer = ({ classId, defaultSubject, topics = [], edit, onDone, onCancel }: Props) => {
  const qc = useQueryClient();
  const [kind, setKind] = useState<LessonKind>(edit?.kind ?? "notes");
  const [title, setTitle] = useState(edit?.title ?? "");
  const [topic, setTopic] = useState(edit?.topic ?? "");
  const [body, setBody] = useState(edit?.body ?? "");
  const [withAssessment, setWithAssessment] = useState(!!edit?.exam);
  const [minutes, setMinutes] = useState(edit?.exam?.timeLimitMinutes?.toString() ?? "");
  const [questions, setQuestions] = useState<Draft[]>(edit?.exam?.questions ?? [blankQuestion()]);

  const save = useMutation({
    mutationFn: async () => {
      const cleanTitle = title.trim();
      const cleanBody = body.trim();
      if (!cleanTitle) throw new Error("Add a title for this post");
      if (!cleanBody) throw new Error("Write the lesson or instructions before posting");
      if (cleanBody.length > MAX_LESSON_CHARS) throw new Error(`Keep the content to ${MAX_LESSON_CHARS} characters or fewer`);
      if (!topic.trim()) throw new Error("Add a topic so students can find this post");

      const assessment = withAssessment && !edit?.examLocked
        ? {
            timeLimitMinutes: minutes.trim() ? Math.round(Number(minutes)) : null,
            questions: questions.map((q) => ({
              question: q.question,
              options: q.options,
              correctIndex: q.correct,
              marks: Math.round(Number(q.marks) || 1),
              note: q.note,
              explanation: q.explanation,
            })),
          }
        : undefined;

      if (edit) {
        return postClassPostUpdate({
          postId: edit.postId,
          title: cleanTitle,
          topic: topic.trim(),
          body: cleanBody,
          ...(edit.examLocked ? {} : withAssessment ? { assessment } : edit.exam ? { removeAssessment: true } : {}),
        });
      }
      return postClassPost({
        classId,
        kind,
        title: cleanTitle,
        subject: defaultSubject,
        topic: topic.trim(),
        body: cleanBody,
        ...(assessment ? { assessment } : {}),
      });
    },
    onSuccess: () => {
      toast.success(edit ? "Your classroom post was updated." : "Posted to the classroom. Students have been notified.");
      qc.invalidateQueries({ queryKey: ["classes", "board", classId] });
      qc.invalidateQueries({ queryKey: ["classes", "mine"] });
      onDone();
    },
    onError: (error: Error) => toast.error(error.message),
  });

  const assessmentAllowed = kind === "classwork" || kind === "test" || kind === "homework";
  const busy = save.isPending;
  const updateQuestion = (index: number, patch: Partial<Draft>) =>
    setQuestions((current) => current.map((question, i) => i === index ? { ...question, ...patch } : question));

  return (
    <section className={styles.card} aria-labelledby="classroom-composer-title">
      <h2 id="classroom-composer-title" style={{ margin: 0, fontSize: "1.2rem" }}>{edit ? "Edit classroom post" : "Draft a classroom post"}</h2>
      <p className={styles.muted}>Write it yourself, then preview your details and post it to this class.</p>

      {!edit && (
        <div className={styles.chips} aria-label="Post type">
          {kinds.map((value) => (
            <button
              key={value}
              type="button"
              className={`${styles.chip} ${kind === value ? styles.chipOn : ""}`}
              aria-pressed={kind === value}
              onClick={() => {
                setKind(value);
                if (value === "test" && !withAssessment) {
                  setWithAssessment(true);
                  if (questions.length === 0) setQuestions([blankQuestion()]);
                }
              }}
            >
              {LESSON_LABEL[value]}{value === "test" ? "" : ""}
            </button>
          ))}
        </div>
      )}

      <label>
        <span className={styles.strong}>Title</span>
        <Input value={title} onChange={(event) => setTitle(event.target.value)} maxLength={120} placeholder="e.g. Quadratic equations: solving by factorising" />
      </label>

      <div className={styles.row}>
        <label className={styles.grow}>
          <span className={styles.strong}>Subject</span>
          <Input value={defaultSubject ?? ""} disabled aria-label="Class subject" />
        </label>
        <label className={styles.grow}>
          <span className={styles.strong}>Topic</span>
          <Input list={`class-topics-${classId}`} value={topic} onChange={(event) => setTopic(event.target.value)} maxLength={80} placeholder="e.g. Algebra" />
          <datalist id={`class-topics-${classId}`}>
            {topics.map((item) => <option key={item} value={item} />)}
          </datalist>
        </label>
      </div>

      <label>
        <span className={styles.strong}>{kind === "notes" ? "Lesson content" : "Content and instructions"}</span>
        <Textarea rows={10} value={body} onChange={(event) => setBody(event.target.value)} maxLength={MAX_LESSON_CHARS} placeholder="Write your lesson, instructions, or guidance for students…" />
        <span className={styles.muted}>{body.length} / {MAX_LESSON_CHARS} characters · Use ## for a heading, - for a bullet, and blank lines between paragraphs.</span>
      </label>

      {!edit && assessmentAllowed && (
        <label className={styles.row} style={{ alignItems: "flex-start" }}>
          <input type="checkbox" checked={withAssessment} onChange={(event) => setWithAssessment(event.target.checked)} />
          <span><b>Add auto-marked questions</b><br /><span className={styles.muted}>Students answer online; Klassroot marks their answers automatically.</span></span>
        </label>
      )}
      {edit && edit.exam && (
        <label className={styles.row} style={{ alignItems: "flex-start" }}>
          <input type="checkbox" checked={withAssessment} disabled={edit.examLocked} onChange={(event) => setWithAssessment(event.target.checked)} />
          <span><b>Auto-marked questions</b><br /><span className={styles.muted}>{edit.examLocked ? "A student has started this assessment, so its questions cannot be changed or removed." : "Turn this off to remove the assessment."}</span></span>
        </label>
      )}

      {withAssessment && assessmentAllowed && !edit?.examLocked && (
        <div className={styles.card} style={{ boxShadow: "none", background: "var(--surface)" }}>
          <h3 style={{ margin: 0, fontSize: "1rem" }}>Questions ({questions.length}/{MAX_QUESTIONS})</h3>
          <p className={styles.muted}>Enter each question and its answer options, then select the correct answer.</p>
          <label>
            <span className={styles.strong}>Time limit in minutes (optional)</span>
            <Input type="number" min="1" max="240" inputMode="numeric" value={minutes} onChange={(event) => setMinutes(event.target.value)} placeholder="No time limit" />
          </label>
          {questions.map((question, index) => (
            <fieldset key={index} className={styles.card} style={{ boxShadow: "none", gap: "var(--spacing-2)" }}>
              <legend className={styles.strong}>Question {index + 1}</legend>
              <label>
                <span className={styles.muted}>Question text</span>
                <Textarea rows={3} value={question.question} maxLength={500} onChange={(event) => updateQuestion(index, { question: event.target.value })} placeholder="Write the question…" />
              </label>
              {question.options.map((option, optionIndex) => (
                <div key={optionIndex} className={styles.row}>
                  <label className={styles.row} style={{ gap: 6 }} title="Select as the correct answer">
                    <input type="radio" name={`correct-${classId}-${index}`} checked={question.correct === optionIndex} onChange={() => updateQuestion(index, { correct: optionIndex })} />
                    <span className={styles.muted}>{String.fromCharCode(65 + optionIndex)}</span>
                  </label>
                  <Input className={styles.grow} value={option} maxLength={200} onChange={(event) => {
                    const next = [...question.options];
                    next[optionIndex] = event.target.value;
                    updateQuestion(index, { options: next });
                  }} placeholder={`Answer option ${String.fromCharCode(65 + optionIndex)}`} />
                </div>
              ))}
              <div className={styles.row}>
                <label className={styles.grow}><span className={styles.muted}>Marks</span><Input type="number" min="1" max="10" value={question.marks} onChange={(event) => updateQuestion(index, { marks: event.target.value })} /></label>
                {questions.length > 1 && <Button type="button" size="sm" variant="outline" onClick={() => setQuestions((current) => current.filter((_, i) => i !== index))}><Trash2 size={14} /> Remove question</Button>}
              </div>
              <label><span className={styles.muted}>Explanation shown after submission (optional)</span><Textarea rows={2} maxLength={600} value={question.explanation} onChange={(event) => updateQuestion(index, { explanation: event.target.value })} /></label>
              <label><span className={styles.muted}>Private marking note for you (optional)</span><Input maxLength={500} value={question.note} onChange={(event) => updateQuestion(index, { note: event.target.value })} /></label>
            </fieldset>
          ))}
          {questions.length < MAX_QUESTIONS && (
            <Button type="button" size="sm" variant="outline" onClick={() => setQuestions((current) => [...current, blankQuestion()])}><Plus size={14} /> Add question</Button>
          )}
        </div>
      )}

      {edit?.attachments.length ? <p className={styles.muted}>Existing attachments will be kept when you save.</p> : null}
      <div className={styles.row}>
        <Button type="button" disabled={busy} onClick={() => save.mutate()}><Send size={14} /> {busy ? "Saving…" : edit ? "Save changes" : "Post to this class"}</Button>
        <Button type="button" variant="outline" disabled={busy} onClick={onCancel}>Cancel</Button>
      </div>
    </section>
  );
};

// Keep this import used for consumers that show a loading state while loading a post to edit.
export { Skeleton };
