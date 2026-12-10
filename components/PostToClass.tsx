import { useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Send } from "lucide-react";
import { toast } from "sonner";
import { Button } from "./Button";
import { Input } from "./Input";
import type { Diagram } from "../helpers/aiParse";
import { LESSON_LABEL, MAX_QUESTIONS, type LessonKind } from "../helpers/classroomLessons";
import { getMyClasses } from "../endpoints/class/mine_GET.schema";
import { postClassPost } from "../endpoints/class/post_create_POST.schema";
import styles from "./PostToClass.module.css";

export type PostableQuestion = { question: string; options: string[]; correctIndex: number };

// Sends what the Tutor Assistant wrote (a lesson, a taught topic or exam questions) to a classroom the person teaches in.
// Questions become a computer-based, auto-marked classwork, test or homework.
export const PostToClass = ({ title, body, questions, diagram, disabled }: { title: string; body: string; questions?: PostableQuestion[]; diagram?: Diagram | null; disabled?: boolean }) => {
  const qc = useQueryClient();
  const hasQuestions = !!questions && questions.length > 0;
  const [open, setOpen] = useState(false);
  const [classId, setClassId] = useState("");
  const [kind, setKind] = useState<LessonKind>(hasQuestions ? "test" : "notes");
  const [postTitle, setPostTitle] = useState(title);
  const [minutes, setMinutes] = useState("");
  const mine = useQuery({ queryKey: ["classes", "mine"], queryFn: getMyClasses, staleTime: 30 * 1000, enabled: open });
  const classes = (mine.data?.teaching ?? []).filter((c) => c.status === "published");
  const kinds: LessonKind[] = hasQuestions ? ["test", "classwork", "homework"] : ["notes", "classwork", "homework", "other"];

  const send = useMutation({
    mutationFn: postClassPost,
    onSuccess: () => {
      toast.success("Posted to the classroom. Students have been notified.");
      qc.invalidateQueries({ queryKey: ["classroom"] });
      setOpen(false);
    },
    onError: (e: Error) => toast.error(e.message),
  });

  if (!open) {
    return (
      <div>
        <Button size="sm" disabled={disabled} onClick={() => { setPostTitle(title); setOpen(true); }}><Send size={14} /> Post to a classroom</Button>
      </div>
    );
  }

  const submit = () => {
    if (disabled) {
      toast.error("Add a title and content before posting");
      return;
    }
    if (!classId) {
      toast.error("Choose a classroom first");
      return;
    }
    const limit = Math.round(Number(minutes));
    send.mutate({
      classId: Number(classId),
      kind,
      title: postTitle.trim() || title,
      ...(diagram ? { diagram } : {}),
      body: hasQuestions ? `${body || "Answer every question."}` : body,
      ...(hasQuestions
        ? {
            assessment: {
              timeLimitMinutes: limit > 0 ? limit : null,
              questions: (questions ?? []).slice(0, MAX_QUESTIONS).map((q) => ({ question: q.question, options: q.options, correctIndex: q.correctIndex })),
            },
          }
        : {}),
    });
  };

  return (
    <div className={styles.box}>
      <strong>Post to a classroom</strong>
      <p className={styles.muted}>
        {hasQuestions
          ? `Students answer on screen and are marked automatically. ${questions!.length > MAX_QUESTIONS ? `Only the first ${MAX_QUESTIONS} questions are posted. ` : ""}Check every answer first.`
          : "Students see this in the classroom and are notified. Check the facts first."}
      </p>
      {mine.isLoading ? (
        <p className={styles.muted}>Loading your classrooms…</p>
      ) : classes.length === 0 ? (
        <p className={styles.muted}>You have no open classroom yet. Create one under Classes, then come back.</p>
      ) : (
        <>
          <select className={styles.select} value={classId} onChange={(e) => setClassId(e.target.value)} aria-label="Classroom">
            <option value="">Choose a classroom…</option>
            {classes.map((c) => (
              <option key={c.id} value={c.id}>{c.title}</option>
            ))}
          </select>
          <div className={styles.row}>
            <select className={styles.select} value={kind} onChange={(e) => setKind(e.target.value as LessonKind)} aria-label="Post type">
              {kinds.map((k) => (
                <option key={k} value={k}>{LESSON_LABEL[k]}</option>
              ))}
            </select>
            {hasQuestions && (
              <Input type="number" inputMode="numeric" placeholder="Time limit in minutes (optional)" value={minutes} onChange={(e) => setMinutes(e.target.value)} />
            )}
          </div>
          <Input placeholder="Title" value={postTitle} maxLength={120} onChange={(e) => setPostTitle(e.target.value)} />
          <div className={styles.row}>
            <Button size="sm" disabled={disabled || send.isPending} onClick={submit}>{send.isPending ? "Posting…" : "Post now"}</Button>
            <Button size="sm" variant="outline" onClick={() => setOpen(false)}>Cancel</Button>
          </div>
        </>
      )}
    </div>
  );
};
