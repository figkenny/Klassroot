import { useState } from "react";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import { Button } from "./Button";
import { Input } from "./Input";
import type { ClassItem } from "../helpers/classTypes";
import { postClassReschedule } from "../endpoints/class/reschedule_POST.schema";
import styles from "./ClassesView.module.css";

// "2026-10-20T14:30" in the tutor's own time zone, as the date-time field expects
const toLocalInput = (iso: string) => {
  const d = new Date(iso);
  const local = new Date(d.getTime() - d.getTimezoneOffset() * 60_000);
  return local.toISOString().slice(0, 16);
};

export const RescheduleForm = ({ item, onDone }: { item: ClassItem; onDone: () => void }) => {
  const qc = useQueryClient();
  const [startsAt, setStartsAt] = useState(item.durationMinutes > 0 ? toLocalInput(item.startsAt) : "");
  const [duration, setDuration] = useState(String(item.durationMinutes || 60));
  const [link, setLink] = useState("");
  const [until, setUntil] = useState(item.enrollUntil ? toLocalInput(item.enrollUntil) : "");

  const save = useMutation({
    mutationFn: postClassReschedule,
    onSuccess: () => {
      toast.success("Class rescheduled. Your students were notified and a post was added to the class board.");
      qc.invalidateQueries({ queryKey: ["classes"] });
      onDone();
    },
    onError: (e: Error) => toast.error(e.message),
  });

  return (
    <div className={styles.rescheduleBox}>
      <strong>Move this class to a new time</strong>
      <div className={styles.grid2}>
        <div>
          <label className={styles.fieldLabel}>New start time</label>
          <Input type="datetime-local" value={startsAt} onChange={(e) => setStartsAt(e.target.value)} />
        </div>
        <div>
          <label className={styles.fieldLabel}>Minutes</label>
          <Input type="number" inputMode="numeric" value={duration} onChange={(e) => setDuration(e.target.value)} />
        </div>
      </div>
      <Input placeholder="New live class link (optional, leave blank to keep the current one)" value={link} onChange={(e) => setLink(e.target.value)} />
      <div>
        <label className={styles.fieldLabel}>Stop taking new students at (optional)</label>
        <Input type="datetime-local" value={until} onChange={(e) => setUntil(e.target.value)} />
        <span className={styles.muted}>Leave blank and the class stays open until you close it or every seat is taken.</span>
      </div>
      <div className={styles.actions}>
        <Button
          size="sm"
          disabled={save.isPending || !startsAt}
          onClick={() =>
            save.mutate({
              classId: item.id,
              startsAt: new Date(startsAt).toISOString(),
              durationMinutes: Math.floor(Number(duration)),
              joinLink: link,
              enrollUntil: until ? new Date(until).toISOString() : null,
            })
          }
        >
          Save new time
        </Button>
        <Button size="sm" variant="outline" onClick={onDone}>Cancel</Button>
      </div>
    </div>
  );
};