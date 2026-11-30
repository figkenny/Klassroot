// Browser-safe: how ledger entries are grouped as money a member SPENT or MOVED OUT.
export const SPEND_KINDS = ["classroom_payment", "course_payment", "job_escrow", "quiz_entry", "pq_subscription", "voucher_purchase", "tutor_fee"] as const;
export const MOVED_KINDS = ["withdrawal", "transfer_out"] as const;
// returns that cancel part of what was spent / moved out
export const OFFSET_KINDS = ["job_refund", "refund", "voucher_refund", "withdrawal_refund"] as const;

export type SpendKey = "classes" | "courses" | "jobs" | "quiz" | "pastq" | "gifts" | "tutorfee" | "withdrawn" | "sent";

export const SPEND_KEY_OF: Record<string, SpendKey> = {
  classroom_payment: "classes",
  course_payment: "courses",
  job_escrow: "jobs",
  job_refund: "jobs",
  quiz_entry: "quiz",
  pq_subscription: "pastq",
  voucher_purchase: "gifts",
  voucher_refund: "gifts",
  tutor_fee: "tutorfee",
  withdrawal: "withdrawn",
  withdrawal_refund: "withdrawn",
  transfer_out: "sent",
};

export const SPEND_LABEL: Record<SpendKey, string> = {
  classes: "Classes",
  courses: "Courses",
  jobs: "Jobs and services",
  quiz: "Quiz entries",
  pastq: "Past Questions",
  gifts: "Gift vouchers",
  tutorfee: "Tutor platform fee",
  withdrawn: "Withdrawn to bank",
  sent: "Sent to other members",
};

// Money that left the wallet to another person or to the bank rather than being spent on Klassroot
export const MOVED_KEYS: SpendKey[] = ["withdrawn", "sent"];
