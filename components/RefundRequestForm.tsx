import { useState } from "react";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import { Button } from "./Button";
import { Textarea } from "./Textarea";
import { postRefundRequest } from "../endpoints/refund/request_POST.schema";
import styles from "./ClassesView.module.css";

// "Request a refund": the student gives a reason and an admin decides. The server checks eligibility.
export const RefundRequestForm = ({ kind, targetId, title }: { kind: "class" | "course"; targetId: number; title: string }) => {
  const qc = useQueryClient();
  const [open, setOpen] = useState(false);
  const [reason, setReason] = useState("");
  const send = useMutation({
    mutationFn: postRefundRequest,
    onSuccess: () => {
      toast.success("Refund request sent. We'll tell you the decision in your notifications.");
      setOpen(false);
      setReason("");
      qc.invalidateQueries({ queryKey: ["refunds"] });
    },
    onError: (e: Error) => toast.error(e.message),
  });

  if (!open) {
    return (
      <div>
        <Button size="sm" variant="ghost" onClick={() => setOpen(true)}>Request a refund</Button>
      </div>
    );
  }
  return (
    <div className={styles.rescheduleBox}>
      <strong>Refund request: {title}</strong>
      <span className={styles.muted}>
        {kind === "class"
          ? "Class refunds can be requested before the class starts."
          : "Course refunds can be requested within 7 days of buying, before you pay for or take the exam."}
      </span>
      <Textarea rows={3} placeholder="Why would you like a refund? (at least 10 characters)" value={reason} onChange={(e) => setReason(e.target.value)} maxLength={500} />
      <div className={styles.actions}>
        <Button size="sm" disabled={send.isPending} onClick={() => send.mutate({ kind, targetId, reason })}>Send request</Button>
        <Button size="sm" variant="outline" onClick={() => setOpen(false)}>Cancel</Button>
      </div>
    </div>
  );
};