export const supportCategories = {
  support: [
    ["account", "Account problem"],
    ["payment", "Payment or deposit"],
    ["withdrawal", "Withdrawal"],
    ["task", "Class or course question"],
    ["other", "Something else"],
  ],
  dispute: [
    ["wrongful_rejection", "Unfair removal or rejection"],
    ["no_payment", "Refused payment or refund"],
    ["fake_task", "Fake class or course"],
    ["fraud", "Fraud"],
    ["missing_payment", "Missing payment"],
    ["harassment", "Harassment"],
    ["other", "Other"],
  ],
} as const;

export const allSupportCategoryKeys = [
  "account", "payment", "withdrawal", "task", "other",
  "wrongful_rejection", "no_payment", "fake_task", "fraud", "missing_payment", "harassment",
] as const;