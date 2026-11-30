import { useQuery } from "@tanstack/react-query";
import { Button } from "./Button";
import { Skeleton } from "./Skeleton";
import { ClassroomComposer, type Draft, type EditInit } from "./ClassroomComposer";
import { asLessonKind } from "../helpers/classroomLessons";
import { getClassLesson } from "../endpoints/class/lesson_GET.schema";
import { getClassAssessment } from "../endpoints/class/assessment_GET.schema";
import styles from "./Classroom.module.css";

// A tutor's "Edit" screen for a post they already made: loads the post (and its questions with the correct answers,
// which only the tutor can fetch) and opens the same form used for new posts, filled in.
export const ClassroomEditPost = ({
  classId,
  postId,
  subject,
  topics,
  onDone,
  onCancel,
}: {
  classId: number;
  postId: number;
  subject: string;
  topics: string[];
  onDone: () => void;
  onCancel: () => void;
}) => {
  const post = useQuery({ queryKey: ["classes", "edit", postId, "post"], queryFn: () => getClassLesson(postId), gcTime: 0 });
  const hasExam = !!post.data?.assessment;
  const exam = useQuery({ queryKey: ["classes", "edit", postId, "exam"], queryFn: () => getClassAssessment(postId), enabled: hasExam, gcTime: 0 });

  const failed = post.error || exam.error;
  if (failed) {
    return (
      <div className={styles.card}>
        <p className={styles.muted}>{((post.error || exam.error) as Error).message}</p>
        <Button variant="outline" onClick={onCancel}>Back</Button>
      </div>
    );
  }
  if (!post.data || (hasExam && !exam.data)) return <Skeleton style={{ height: 240 }} />;

  const p = post.data;
  const guide = exam.data?.guide ?? [];
  const questions: Draft[] = guide.map((g) => ({
    question: g.question,
    options: [...g.options, "", "", "", ""].slice(0, Math.max(4, g.options.length)),
    correct: g.correctIndex,
    marks: String(g.marks),
    note: g.note ?? "",
    explanation: g.explanation ?? "",
  }));
  const init: EditInit = {
    postId: p.id,
    kind: asLessonKind(p.kind),
    title: p.title,
    topic: p.topic === "General" ? "" : p.topic,
    body: p.body,
    attachments: p.attachments ?? [],
    exam: hasExam && exam.data ? { timeLimitMinutes: exam.data.timeLimitMinutes, questions } : null,
    examLocked: (exam.data?.attempts ?? []).length > 0,
  };
  return <ClassroomComposer classId={classId} defaultSubject={subject} subjects={[subject]} topics={topics} edit={init} onDone={onDone} onCancel={onCancel} />;
};
