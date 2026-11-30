import { useState } from "react";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import { Button } from "./Button";
import { Input } from "./Input";
import { postTutorFee } from "../endpoints/admin/tutor_fee_POST.schema";
import type { TutorApplicationRow } from "../endpoints/admin/tutors_GET.schema";
import styles from "../pages/support.module.css";

const STANDARD_NAIRA = 5000;

// Admin: set one tutor's platform fee. ₦0 waives it; the tutor still passes the course before getting the appointment letter.
export const TutorFeeControl = ({ t }: { t: TutorApplicationRow }) => {
  const qc = useQueryClient();
  const current = t.feeOverrideKobo == null ? STANDARD_NAIRA : t.feeOverrideKobo / 100;
  const [value, setValue] = useState(String(current));
  const save = useMutation({
    mutationFn: postTutorFee,
    onSuccess: (_r, v) => {
      toast.success(v.feeKobo === null ? "Standard fee restored" : v.feeKobo === 0 ? "Fee waived: this tutor pays ₦0" : "Fee updated");
      qc.invalidateQueries({ queryKey: ["admin", "tutors"] });
    },
    onError: (e: Error) => toast.error(e.message),
  });

  return (
    <div className={styles.reply}>
      <strong>Platform fee: ₦{current.toLocaleString()}</strong>
      <span className={styles.muted}> {t.feeOverrideKobo == null ? "(standard)" : t.feeOverrideKobo === 0 ? "(waived)" : "(set by admin)"}</span>
      <div className={styles.seg}>
        <Input
          type="number"
          inputMode="numeric"
          min={0}
          max={STANDARD_NAIRA}
          style={{ maxWidth: 140 }}
          aria-label="Platform fee in naira"
          value={value}
          onChange={(e) => setValue(e.target.value)}
        />
        <Button
          size="sm"
          disabled={save.isPending || value.trim() === "" || Number(value) < 0}
          onClick={() => save.mutate({ id: t.id, feeKobo: Math.round(Number(value) * 100) })}
        >
          Set fee
        </Button>
        <Button size="sm" variant="outline" disabled={save.isPending} onClick={() => { setValue("0"); save.mutate({ id: t.id, feeKobo: 0 }); }}>
          Waive (₦0)
        </Button>
        {t.feeOverrideKobo != null && (
          <Button size="sm" variant="ghost" disabled={save.isPending} onClick={() => { setValue(String(STANDARD_NAIRA)); save.mutate({ id: t.id, feeKobo: null }); }}>
            Use standard fee
          </Button>
        )}
      </div>
      <span className={styles.muted}>The tutor still has to pass the free course before getting the appointment letter.</span>
    </div>
  );
};
