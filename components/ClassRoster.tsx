import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import { Button } from "./Button";
import { Skeleton } from "./Skeleton";
import { UserAvatar } from "./UserAvatar";
import { formatNaira } from "../helpers/formatNaira";
import { getClassStudents } from "../endpoints/class/students_GET.schema";
import { postRemoveStudent } from "../endpoints/class/remove_student_POST.schema";
import styles from "./ClassesView.module.css";

// The students in a class, with a "Remove and refund" button for the tutor.
export const ClassRoster = ({ classId }: { classId: number }) => {
  const qc = useQueryClient();
  const q = useQuery({ queryKey: ["classes", "roster", classId], queryFn: () => getClassStudents(classId) });
  const remove = useMutation({
    mutationFn: postRemoveStudent,
    onSuccess: (r) => {
      toast.success(r.refundedKobo > 0 ? `Student removed and ${formatNaira(r.refundedKobo)} refunded.` : "Student removed.");
      qc.invalidateQueries({ queryKey: ["classes"] });
      qc.invalidateQueries({ queryKey: ["me"] });
    },
    onError: (e: Error) => toast.error(e.message),
  });

  if (!q.data) return <Skeleton style={{ height: 80 }} />;
  if (q.data.items.length === 0) return <p className={styles.muted}>No students have joined yet.</p>;
  return (
    <div className={styles.rescheduleBox}>
      <strong>{q.data.items.length} student{q.data.items.length === 1 ? "" : "s"}</strong>
      {q.data.items.map((s) => (
        <div key={s.studentId} className={styles.actions}>
          <UserAvatar name={s.name} url={s.avatarUrl} className={styles.avatar} />
          <span style={{ flex: 1 }}>
            {s.name} <span className={styles.muted}>paid {formatNaira(s.paidKobo)}</span>
          </span>
          <Button
            size="sm"
            variant="destructive"
            disabled={remove.isPending}
            onClick={() => {
              const reason = window.prompt(`Remove ${s.name} and refund ${formatNaira(s.paidKobo)}? Optionally write a reason for them:`, "");
              if (reason !== null) remove.mutate({ classId, studentId: s.studentId, reason });
            }}
          >
            Remove and refund
          </Button>
        </div>
      ))}
    </div>
  );
};