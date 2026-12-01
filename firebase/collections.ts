// Collection names and the rules for building document IDs (see docs/FIRESTORE_DATA_DESIGN.md).
// Uniqueness comes from the document ID, because Firestore has no unique constraints.
export const C = {
  users: "users",
  userSecrets: "userSecrets",
  sessions: "sessions",
  loginAttempts: "loginAttempts",
  passwordResets: "passwordResets",
  wallets: "wallets",
  ledger: "ledger",
  deposits: "deposits",
  withdrawals: "withdrawals",
  classrooms: "classrooms",
  classEnrollments: "classEnrollments",
  courses: "courses",
  courseEnrollments: "courseEnrollments",
  appSettings: "appSettings",
  fraudFlags: "fraudFlags",
  walletTransfers: "walletTransfers",
  bankAccounts: "bankAccounts",
  auditLog: "auditLog",
  emailKeys: "emailKeys",
  referrals: "referrals",
  tutorApplications: "tutorApplications",
  supportAgents: "supportAgents",
  financeTeam: "financeTeam",
  transferLookups: "transferLookups",
  kpLedger: "kpLedger",
  kpLocks: "kpLocks",
  recruitCommissions: "tutorRecruitCommissions",
  courseLessons: "courseLessons",
  lessonProgress: "lessonProgress",
  certificates: "certificates",
} as const;

export const id = {
  classEnrollment: (classId: string | number, studentId: string | number) => `${classId}_${studentId}`,
  courseEnrollment: (courseId: string | number, studentId: string | number) => `${courseId}_${studentId}`,
  conversion: (provider: string, externalTxId: string) => `${provider}_${externalTxId}`.replace(/\//g, "_"),
  // a login attempt record per email per minute window; used for rate limiting
  emailKey: (email: string) => encodeURIComponent(email.trim().toLowerCase()).replace(/%/g, "~"),
};
