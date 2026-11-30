import { useEffect, useState } from "react";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { Star } from "lucide-react";
import { toast } from "sonner";
import { Button } from "./Button";
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogDescription } from "./Dialog";
import { Textarea } from "./Textarea";
import { postReviewRate } from "../endpoints/review/rate_POST.schema";
import styles from "./RatingDialog.module.css";

export const RatingDialog = ({
  submissionId,
  partyName,
  onClose,
}: {
  submissionId: number | null;
  partyName: string;
  onClose: () => void;
}) => {
  const qc = useQueryClient();
  const [rating, setRating] = useState(0);
  const [comment, setComment] = useState("");

  useEffect(() => {
    setRating(0);
    setComment("");
  }, [submissionId]);

  const rate = useMutation({
    mutationFn: postReviewRate,
    onSuccess: () => {
      toast.success("Thanks for your rating");
      qc.invalidateQueries({ queryKey: ["worker"] });
      qc.invalidateQueries({ queryKey: ["profile"] });
      onClose();
    },
    onError: (e: Error) => toast.error(e.message),
  });

  return (
    <Dialog open={submissionId !== null} onOpenChange={(o) => !o && onClose()}>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>Rate {partyName}</DialogTitle>
          <DialogDescription>How was your experience? Your rating helps keep Klassroot trustworthy.</DialogDescription>
        </DialogHeader>
        <div className={styles.body}>
          <div className={styles.stars} role="radiogroup" aria-label="Rating">
            {[1, 2, 3, 4, 5].map((n) => (
              <button
                key={n}
                type="button"
                className={styles.star}
                role="radio"
                aria-checked={rating === n}
                aria-label={`${n} star${n === 1 ? "" : "s"}`}
                onClick={() => setRating(n)}
              >
                <Star size={34} className={n <= rating ? styles.on : styles.off} fill={n <= rating ? "currentColor" : "none"} />
              </button>
            ))}
          </div>
          <Textarea
            placeholder="Write a short review (optional)"
            maxLength={300}
            value={comment}
            onChange={(e) => setComment(e.target.value)}
          />
          <Button
            disabled={rate.isPending || rating === 0 || submissionId === null}
            onClick={() => submissionId !== null && rate.mutate({ submissionId, rating, comment })}
          >
            Submit rating
          </Button>
        </div>
      </DialogContent>
    </Dialog>
  );
};