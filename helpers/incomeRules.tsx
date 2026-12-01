// Browser-safe: which ledger entries count as money a member has EARNED (not deposits, transfers or refunds).
export const INCOME_KINDS = ["task_earning", "job_earning", "classroom_earning", "course_earning", "quiz_prize", "referral_reward", "offer_reward"] as const;
export type IncomeKind = (typeof INCOME_KINDS)[number];

export const INCOME_LABEL: Record<IncomeKind, string> = {
  task_earning: "Tasks",
  job_earning: "Jobs and services",
  classroom_earning: "Teaching classes",
  course_earning: "Courses",
  quiz_prize: "Quiz prizes",
  referral_reward: "Invites and recruits",
  offer_reward: "Offers",
};
