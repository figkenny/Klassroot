import { useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Pencil, Send, Trash2 } from "lucide-react";
import { ClassroomEditPost } from "./ClassroomEditPost";
import { BackLink } from "./BackLink";
import { toast } from "sonner";
import { Badge } from "./Badge";
import { Button } from "./Button";
import { Input } from "./Input";
import { Skeleton } from "./Skeleton";
import { UserAvatar } from "./UserAvatar";
import { ClassroomExam } from "./ClassroomExam";
import { KlassrootBadge } from "./KlassrootBadge";
import { LessonText } from "./LessonText";
import { ProtectedFile } from "./ProtectedFile";
import { AiDiagram } from "./AiDiagram";
import { formatChatTime } from "../helpers/formatChatTime";
import { LESSON_LABEL, asLessonKind } from "../helpers/classroomLessons";
import { getClassLesson } from "../endpoints/class/lesson_GET.schema";
import { postClassComment } from "../endpoints/class/comment_create_POST.schema";
import { postBoardDelete } from "../endpoints/class/board_delete_POST.schema";
import boardStyles from "./ClassroomBoard.module.css";
import styles from "./Classroom.module.css";

// One lesson, note, classwork, test or homework in full, with its exam (if it has one) and the discussion under it.
export const ClassroomLesson = ({ classId, postId, onBack }: { classId: number; postId: number; onBack: () => void }) => {
  const qc = useQueryClient();
  const [draft, setDraft] = useState("");
  const [editing, setEditing] = useState(false);
  const key = ["classes", "board", classId, "lesson", postId];
  const q = useQuery({ queryKey: key, queryFn: () => getClassLesson(postId) });
  const refresh = () => qc.invalidateQueries({ queryKey: ["classes", "board", classId] });

  const comment = useMutation({
    mutationFn: postClassComment,
    onSuccess: () => {
      setDraft("");
      refresh();
    },
    onError: (e: Error) => toast.error(e.message),
  });
  const del = useMutation({
    mutationFn: postBoardDelete,
    onSuccess: (_r, v) => {
      refresh();
      if (v.postId) onBack();
    },
    onError: (e: Error) => toast.error(e.message),
  });

  if (!q.data) {
    return q.error ? (
      <div className={styles.card}>
        <p className={styles.muted}>{(q.error as Error).message}</p>
        <Button variant="outline" onClick={onBack}>Back</Button>
      </div>
    ) : (
      <Skeleton style={{ height: 200 }} />
    );
  }
  const p = q.data;
  if (p.classId !== classId) return <div className={styles.card}><p role="alert">This lesson does not belong to this classroom.</p><Button variant="outline" onClick={onBack}>Back to the classroom</Button></div>;
  const kind = asLessonKind(p.kind);

  if (editing) {
    return (
      <ClassroomEditPost
        classId={classId}
        postId={p.id}
        subject={p.subject}
        topics={[p.topic]}
        onCancel={() => setEditing(false)}
        onDone={() => {
          setEditing(false);
          qc.invalidateQueries({ queryKey: key });
        }}
      />
    );
  }

  return (
    <div className={styles.wrap}>
      <BackLink onClick={onBack} tone="gold">Back to the classroom</BackLink>

      <div className={styles.card}>
        <div className={styles.badges}>
          <Badge variant="secondary">{LESSON_LABEL[kind]}</Badge>
          <Badge variant="outline">{p.subject}</Badge>
          <Badge variant="outline">{p.topic}</Badge>
          <span className={styles.spacer} />
          {p.isTutor && (
            <Button size="sm" variant="outline" aria-label="Edit post" onClick={() => setEditing(true)}>
              <Pencil size={14} /> Edit
            </Button>
          )}
          {p.canDelete && (
            <Button size="sm" variant="ghost" aria-label="Delete post" disabled={del.isPending} onClick={() => window.confirm("Delete this post, its exam results and its comments?") && del.mutate({ postId: p.id })}>
              <Trash2 size={14} />
            </Button>
          )}
        </div>
        <h3 style={{ margin: 0 }}>{p.title}</h3>
        <span className={styles.muted}>
          {p.author.name} {p.author.isKlassroot && <KlassrootBadge size={14} />} · {new Date(p.createdAt).toLocaleString([], { weekday: "short", day: "numeric", month: "short", year: "numeric", hour: "numeric", minute: "2-digit" })}
        </span>
        {p.diagram && <AiDiagram diagram={p.diagram} />}
        <LessonText text={p.body} />
        {(p.attachments ?? []).map((f) => (
          <ProtectedFile key={f.id} file={f} />
        ))}
      </div>

      {p.assessment && <ClassroomExam postId={p.id} onChanged={refresh} />}

      <div className={styles.card}>
        <strong>Discussion ({p.comments.length})</strong>
        {p.comments.length === 0 && <p className={styles.muted}>No comments yet.</p>}
        {p.comments.map((c) => (
          <div key={c.id} className={boardStyles.comment}>
            <UserAvatar name={c.author.name} url={c.author.avatarUrl} className={boardStyles.small} />
            <div className={`${boardStyles.bubble} ${c.author.isTutor ? boardStyles.bubbleTutor : ""}`}>
              <div className={boardStyles.who}>
                <span className={boardStyles.name}>{c.author.name}</span>
                {c.author.isKlassroot ? <KlassrootBadge size={14} /> : c.author.isTutor && <Badge variant="secondary">Tutor</Badge>}
                <span className={boardStyles.time}>{formatChatTime(c.createdAt)}</span>
                <span className={boardStyles.spacer} />
                {c.canDelete && (
                  <Button size="sm" variant="ghost" aria-label="Delete comment" disabled={del.isPending} onClick={() => del.mutate({ commentId: c.id })}>
                    <Trash2 size={12} />
                  </Button>
                )}
              </div>
              <div className={boardStyles.body}>{c.body}</div>
            </div>
          </div>
        ))}
        {p.canComment && (
          <div className={styles.row}>
            <Input
              className={styles.grow}
              placeholder="Write a comment…"
              value={draft}
              maxLength={1000}
              onChange={(e) => setDraft(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === "Enter" && !e.shiftKey && draft.trim()) {
                  e.preventDefault();
                  comment.mutate({ postId: p.id, body: draft });
                }
              }}
            />
            <Button size="icon-md" aria-label="Send comment" disabled={comment.isPending || !draft.trim()} onClick={() => comment.mutate({ postId: p.id, body: draft })}>
              <Send size={16} />
            </Button>
          </div>
        )}
      </div>
    </div>
  );
};
