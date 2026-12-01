import { useState } from "react";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { Send } from "lucide-react";
import { toast } from "sonner";
import { Button } from "./Button";
import { Input } from "./Input";
import { Textarea } from "./Textarea";
import { JOB_CATEGORIES, MAX_JOB_KOBO, MIN_JOB_KOBO, splitJobPrice, type JobCategory } from "../helpers/jobRules";
import { formatNaira } from "../helpers/formatNaira";
import { postJobCreate } from "../endpoints/jobs/create_POST.schema";
import styles from "./Jobs.module.css";

// Post a job: what you need done and the most you can pay. No money leaves your balance until you pick a worker.
export const PostJobForm = ({ onPosted }: { onPosted: (id: number) => void }) => {
  const qc = useQueryClient();
  const [title, setTitle] = useState("");
  const [description, setDescription] = useState("");
  const [category, setCategory] = useState<JobCategory>(JOB_CATEGORIES[0]);
  const [price, setPrice] = useState("");
  const [days, setDays] = useState("");

  const kobo = Math.round(Number(price || "0") * 100);
  const valid = Number.isFinite(kobo) && kobo >= MIN_JOB_KOBO && kobo <= MAX_JOB_KOBO;
  const split = valid ? splitJobPrice(kobo) : null;

  const create = useMutation({
    mutationFn: postJobCreate,
    onSuccess: (r) => {
      toast.success("Your job is live. Workers can now send offers.");
      qc.invalidateQueries({ queryKey: ["jobs"] });
      onPosted(r.id);
    },
    onError: (e: Error) => toast.error(e.message),
  });

  return (
    <div className={`${styles.card} ${styles.form}`}>
      <strong>Post a job</strong>
      <span className={styles.muted}>
        Typing in Word, data entry, assignments, homework and more. Say exactly what you need and the most you can afford. Workers reply with the time they need,
        and you choose who does it.
      </span>
      <Input placeholder="Title, e.g. Type 20 pages into Word" maxLength={100} value={title} onChange={(e) => setTitle(e.target.value)} />
      <select className={styles.select} value={category} onChange={(e) => setCategory(e.target.value as JobCategory)} aria-label="Category">
        {JOB_CATEGORIES.map((c) => (
          <option key={c} value={c}>{c}</option>
        ))}
      </select>
      <Textarea
        rows={7}
        maxLength={4000}
        placeholder="Describe the job: what to do, how long it is, the format you want (e.g. Word, Times New Roman 12), and anything the worker must know. Do not put phone numbers or emails here."
        value={description}
        onChange={(e) => setDescription(e.target.value)}
      />
      <div className={styles.row}>
        <div className={styles.grow}>
          <div className={styles.label}>Your price (₦): the most you can pay</div>
          <Input type="number" inputMode="decimal" placeholder="e.g. 3000" value={price} onChange={(e) => setPrice(e.target.value)} />
        </div>
        <div className={styles.grow}>
          <div className={styles.label}>Needed within (days, optional)</div>
          <Input type="number" inputMode="numeric" placeholder="e.g. 3" value={days} onChange={(e) => setDays(e.target.value)} />
        </div>
      </div>
      {split && (
        <div className={styles.money}>
          <div className={styles.moneyBox}><span className={styles.muted}>You pay</span><b>{formatNaira(kobo)}</b></div>
          <div className={styles.moneyBox}><span className={styles.muted}>Worker receives</span><b>{formatNaira(split.workerKobo)}</b></div>
          <div className={styles.moneyBox}><span className={styles.muted}>Klassroot fee</span><b>{formatNaira(split.feeKobo)}</b></div>
        </div>
      )}
      <div className={styles.notice}>
        Your money is safe. When you choose a worker, the price is held by Klassroot. The worker is paid only after you approve the finished file, and you can
        download it once you have paid.
      </div>
      <div>
        <Button
          disabled={create.isPending}
          onClick={() => {
            if (!valid) return toast.error("Enter a price between ₦500 and ₦500,000");
            const d = days.trim() ? Math.round(Number(days)) : undefined;
            if (d !== undefined && (!Number.isFinite(d) || d < 1 || d > 60)) return toast.error("Days must be between 1 and 60, or leave it empty");
            create.mutate({ title, description, category, priceKobo: kobo, neededInDays: d });
          }}
        >
          <Send size={14} /> {create.isPending ? "Posting…" : "Post the job"}
        </Button>
      </div>
    </div>
  );
};
