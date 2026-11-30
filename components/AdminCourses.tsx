import { useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import { Badge } from "./Badge";
import { Button } from "./Button";
import { CreateCourseForm } from "./CreateCourseForm";
import { Panel } from "./Panel";
import { Skeleton } from "./Skeleton";
import { Textarea } from "./Textarea";
import { formatNaira } from "../helpers/formatNaira";
import { getAdminCourses } from "../endpoints/admin/courses_GET.schema";
import { postCourseDecide } from "../endpoints/admin/course_decide_POST.schema";
import { postCourseRemove } from "../endpoints/course/remove_POST.schema";
import styles from "../pages/support.module.css";

export const AdminCourses = () => {
  const qc = useQueryClient();
  const q = useQuery({ queryKey: ["admin", "courses"], queryFn: getAdminCourses });
  const [notes, setNotes] = useState<Record<number, string>>({});
  const [open, setOpen] = useState<number | null>(null);
  const [editId, setEditId] = useState<number | null>(null);
  const remove = useMutation({
    mutationFn: postCourseRemove,
    onSuccess: (r) => {
      toast.success(r.result === "deleted" ? "Course deleted" : "Course archived (students who bought it keep access)");
      qc.invalidateQueries({ queryKey: ["admin", "courses"] });
      qc.invalidateQueries({ queryKey: ["courses"] });
    },
    onError: (e: Error) => toast.error(e.message),
  });

  const decide = useMutation({
    mutationFn: postCourseDecide,
    onSuccess: (_r, v) => {
      toast.success(v.approve ? "Course published" : "Course sent back to the tutor");
      qc.invalidateQueries({ queryKey: ["admin", "courses"] });
      qc.invalidateQueries({ queryKey: ["courses"] });
    },
    onError: (e: Error) => toast.error(e.message),
  });

  if (editId !== null) {
    return (
      <Panel title="Edit course">
        <CreateCourseForm isAdmin editId={editId} onDone={() => setEditId(null)} />
      </Panel>
    );
  }

  return (
    <div className={styles.list}>
      {!q.data ? (
        <Skeleton style={{ height: 120 }} />
      ) : q.data.items.length === 0 ? (
        <p className={styles.muted}>No courses yet.</p>
      ) : (
        q.data.items.map((c) => (
          <li key={c.id} className={styles.ticket}>
            <div className={styles.top}>
              <strong>{c.title}</strong>
              <Badge variant={c.status === "pending" ? "warning" : c.status === "published" ? "success" : "destructive"}>{c.status}</Badge>
            </div>
            <span className={styles.muted}>
              {c.creatorName} · {c.category} · course {formatNaira(c.priceKobo)}, exam {formatNaira(c.examFeeKobo)}, certificate{" "}
              {formatNaira(c.certificateFeeKobo)} · pass mark {c.passMarkPercent}%
            </span>
            <p className={styles.muted}>{c.description}</p>
            <Button size="sm" variant="outline" onClick={() => setOpen(open === c.id ? null : c.id)}>
              {open === c.id ? "Hide content" : `Review content (${c.lessons.length} lessons, ${c.questions.length} questions)`}
            </Button>
            {open === c.id && (
              <div className={styles.list}>
                {c.lessons.map((l, i) => (
                  <div key={i} className={styles.reply}>
                    <strong>{i + 1}. {l.title}</strong>
                    <div style={{ whiteSpace: "pre-wrap" }}>{l.content}</div>
                    {l.videoUrl && <a href={l.videoUrl} target="_blank" rel="noreferrer">{l.videoUrl}</a>}
                    {l.videoPlayUrl && (
                      <video src={l.videoPlayUrl} controls preload="metadata" playsInline style={{ width: "100%", borderRadius: "var(--radius-md)", background: "#000" }} />
                    )}
                  </div>
                ))}
                {c.questions.map((qn, i) => (
                  <div key={i} className={styles.reply}>
                    <strong>Q{i + 1}. {qn.question}</strong>
                    {qn.options.map((o, k) => (
                      <div key={k}>{k === qn.correctIndex ? "✔ " : "• "}{o}</div>
                    ))}
                  </div>
                ))}
              </div>
            )}
            <div className={styles.seg}>
              {c.status !== "archived" && <Button size="sm" variant="outline" onClick={() => setEditId(c.id)}>Edit</Button>}
              {c.status !== "archived" && (
                <Button
                  size="sm"
                  variant="destructive"
                  disabled={remove.isPending}
                  onClick={() => window.confirm("Remove this course? It is deleted if nobody bought it, otherwise archived.") && remove.mutate({ courseId: c.id })}
                >
                  Remove
                </Button>
              )}
            </div>
            {c.status === "pending" ? (
              <>
                <Textarea rows={2} placeholder="Note to the tutor (required if you reject)" value={notes[c.id] ?? ""} onChange={(e) => setNotes((n) => ({ ...n, [c.id]: e.target.value }))} />
                <div className={styles.seg}>
                  <Button size="sm" disabled={decide.isPending} onClick={() => decide.mutate({ id: c.id, approve: true, note: notes[c.id] ?? "" })}>Approve and publish</Button>
                  <Button size="sm" variant="destructive" disabled={decide.isPending} onClick={() => decide.mutate({ id: c.id, approve: false, note: notes[c.id] ?? "" })}>Reject</Button>
                </div>
              </>
            ) : (
              c.adminNote && <div className={styles.reply}><strong>Note:</strong> {c.adminNote}</div>
            )}
          </li>
        ))
      )}
      <Panel title="Create a course as admin"><CreateCourseForm isAdmin /></Panel>
    </div>
  );
};