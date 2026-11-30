import { useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { BadgeCheck } from "lucide-react";
import { toast } from "sonner";
import { Button } from "./Button";
import { Skeleton } from "./Skeleton";
import { Textarea } from "./Textarea";
import { UserAvatar } from "./UserAvatar";
import { getCourseReviews } from "../endpoints/course/reviews_GET.schema";
import { postCourseReview } from "../endpoints/course/review_POST.schema";
import { postCourseReviewDelete } from "../endpoints/course/review_delete_POST.schema";
import styles from "./Study.module.css";

const Stars = ({ n }: { n: number }) => <span className={styles.starRead} aria-label={`${n} out of 5`}>{"★".repeat(n)}{"☆".repeat(5 - n)}</span>;

// Reviews written by learners with a real enrolment in the course. One review per enrolment; the writer can edit or remove it.
export const CourseReviews = ({ courseId }: { courseId: number }) => {
  const qc = useQueryClient();
  const q = useQuery({ queryKey: ["courses", "reviews", courseId], queryFn: () => getCourseReviews(courseId) });
  const [editing, setEditing] = useState(false);
  const [rating, setRating] = useState(0);
  const [comment, setComment] = useState("");
  const refresh = () => {
    qc.invalidateQueries({ queryKey: ["courses"] });
    qc.invalidateQueries({ queryKey: ["tutor"] });
  };
  const save = useMutation({
    mutationFn: postCourseReview,
    onSuccess: () => { toast.success("Thanks! Your review is saved."); setEditing(false); refresh(); },
    onError: (e: Error) => toast.error(e.message),
  });
  const remove = useMutation({
    mutationFn: postCourseReviewDelete,
    onSuccess: () => { toast.success("Your review was removed."); refresh(); },
    onError: (e: Error) => toast.error(e.message),
  });
  if (!q.data) return <Skeleton style={{ height: 80 }} />;
  const d = q.data;
  const mine = d.items.find((i) => i.mine);

  return (
    <div className={styles.card}>
      <div className={styles.between}>
        <strong className={styles.title}>Learner reviews</strong>
        {d.summary.count > 0 ? <span><Stars n={Math.round(d.summary.avg)} /> {d.summary.avg} ({d.summary.count})</span> : <span className={styles.muted}>No reviews yet</span>}
      </div>
      <p className={`${styles.muted} ${styles.small}`}><BadgeCheck size={14} /> Only learners enrolled in this course can write a review, and each enrolment gets one.</p>

      {d.canReview && (editing || !mine) && (
        <div className={styles.block}>
          <strong>{mine ? "Edit your review" : "Write a review"}</strong>
          <div className={styles.stars} role="radiogroup" aria-label="Your rating">
            {[1, 2, 3, 4, 5].map((n) => (
              <button key={n} type="button" className={`${styles.star} ${n <= rating ? styles.starOn : ""}`} onClick={() => setRating(n)} aria-label={`${n} star${n === 1 ? "" : "s"}`}>★</button>
            ))}
          </div>
          <Textarea rows={3} maxLength={1000} placeholder="What was it like to learn this course? (optional)" value={comment} onChange={(e) => setComment(e.target.value)} />
          <div className={styles.row}>
            <Button disabled={rating < 1 || save.isPending} onClick={() => save.mutate({ courseId, rating, comment })}>{mine ? "Save changes" : "Post review"}</Button>
            {mine && <Button variant="outline" onClick={() => setEditing(false)}>Cancel</Button>}
          </div>
        </div>
      )}

      {d.items.map((r) => (
        <div key={r.id} className={styles.line}>
          <div className={styles.row} style={{ alignItems: "flex-start", flex: 1 }}>
            <UserAvatar name={r.name} url={r.avatarUrl} className={styles.avatarSmall} />
            <div className={styles.lineMain}>
              <span><b>{r.name}</b> <Stars n={r.rating} /></span>
              {r.comment && <span>{r.comment}</span>}
              <span className={`${styles.muted} ${styles.small}`}>{new Date(r.createdAt).toLocaleDateString()}{r.edited ? " · edited" : ""} · verified enrolment</span>
            </div>
          </div>
          {r.mine && (
            <div className={styles.side}>
              <Button size="sm" variant="outline" onClick={() => { setRating(r.rating); setComment(r.comment); setEditing(true); }}>Edit</Button>
              <Button size="sm" variant="ghost" disabled={remove.isPending} onClick={() => window.confirm("Remove your review?") && remove.mutate({ courseId })}>Remove</Button>
            </div>
          )}
        </div>
      ))}
    </div>
  );
};