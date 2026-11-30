import { splitClassroomPrice } from "./classroomRules";

// Pure rules for the Jobs marketplace (shared by the server, the screens and the automated tests).
export const JOB_CATEGORIES = ["Typing (Word)", "Data entry", "Assignment help", "Homework", "Research and writing", "Design and slides", "Other"] as const;
export type JobCategory = (typeof JOB_CATEGORIES)[number];

export const MIN_JOB_KOBO = 50_000; // ₦500
export const MAX_JOB_KOBO = 50_000_000; // ₦500,000
export const MAX_REVISIONS = 2;
export const AUTO_RELEASE_HOURS = 72; // if the poster says nothing for 3 days after delivery, the worker is paid
export const OVERDUE_GRACE_HOURS = 24; // after the deadline plus a day, the poster can take the money back
export const MAX_BID_HOURS = 24 * 30;
export const MAX_JOBS_PER_DAY = 5;
export const MAX_OPEN_BIDS = 30;

// What a worker is allowed to hand in (private; only the poster, the worker and admins can ever open it)
export const JOB_FILE_TYPES = {
  docx: "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
  doc: "application/msword",
  pdf: "application/pdf",
  xlsx: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
  xls: "application/vnd.ms-excel",
  pptx: "application/vnd.openxmlformats-officedocument.presentationml.presentation",
  csv: "text/csv",
  txt: "text/plain",
  zip: "application/zip",
} as const;
export type JobFileType = keyof typeof JOB_FILE_TYPES;
export const MAX_JOB_FILE_BYTES = 20 * 1024 * 1024;

export const jobFileTypeOf = (name: string): JobFileType | null => {
  const e = name.toLowerCase().split(".").pop() ?? "";
  return e in JOB_FILE_TYPES ? (e as JobFileType) : null;
};

// The first bytes must match the type (text and csv have no signature, so only their size is checked)
export const jobFileBytesMatch = (t: JobFileType, b: Uint8Array): boolean => {
  if (t === "txt" || t === "csv") return true;
  if (b.length < 4) return false;
  if (t === "pdf") return b[0] === 0x25 && b[1] === 0x50 && b[2] === 0x44 && b[3] === 0x46;
  if (t === "doc" || t === "xls") return b[0] === 0xd0 && b[1] === 0xcf && b[2] === 0x11 && b[3] === 0xe0;
  return b[0] === 0x50 && b[1] === 0x4b; // docx, xlsx, pptx, zip are zip containers
};

export type JobStatus = "open" | "assigned" | "submitted" | "paid" | "disputed" | "refunded" | "cancelled";

// The same fee as classes, courses and exams. The worker receives the rest.
export const splitJobPrice = (priceKobo: number) => {
  const { feeKobo, tutorKobo } = splitClassroomPrice(priceKobo);
  return { feeKobo, workerKobo: tutorKobo };
};

export const autoReleaseAt = (submittedAt: Date): Date => new Date(submittedAt.getTime() + AUTO_RELEASE_HOURS * 3600_000);

// The poster may take the escrow back only when the worker missed the deadline by more than the grace period.
export const canRefundOverdue = (j: { status: string; dueAt: Date | string | null }, now: Date = new Date()): boolean =>
  j.status === "assigned" && !!j.dueAt && now.getTime() > new Date(j.dueAt).getTime() + OVERDUE_GRACE_HOURS * 3600_000;

export const dueFromHours = (hours: number, now: Date = new Date()): Date => new Date(now.getTime() + hours * 3600_000);

export const formatHours = (h: number): string => (h < 24 ? `${h} hour${h === 1 ? "" : "s"}` : `${Math.round(h / 24)} day${Math.round(h / 24) === 1 ? "" : "s"}`);
