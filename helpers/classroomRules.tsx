import { platformRules } from "./platformRules";

// Pure rules shared by the server and the automated tests.
export const MIN_CLASS_PRICE_KOBO = 50000; // ₦500
export const MAX_CLASS_PRICE_KOBO = 50_000_000; // ₦500,000

// Klassroot's service fee is taken from the class price (rounded down, so the tutor never gets less than the rest).
// The SAME fee applies to classes, course prices, exam fees and certificate fees.
export const splitClassroomPrice = (priceKobo: number): { feeKobo: number; tutorKobo: number } => {
  const feeKobo = Math.floor((priceKobo * platformRules.ownerFeePercent) / 100);
  return { feeKobo, tutorKobo: priceKobo - feeKobo };
};

// Refund rules (pure, so the server and the tests agree).
export const COURSE_REFUND_DAYS = 7;

// A class can be refunded on request until it starts.
export const classRefundEligible = (startsAt: Date | string, now: Date = new Date()): boolean =>
  new Date(startsAt).getTime() > now.getTime();

// A course can be refunded on request within 7 days of buying it, as long as no exam was paid for or attempted.
export const courseRefundEligible = (a: {
  boughtAt: Date | string;
  examPaid: boolean;
  attempts: number;
  now?: Date;
}): boolean => {
  const now = (a.now ?? new Date()).getTime();
  const age = now - new Date(a.boughtAt).getTime();
  return age <= COURSE_REFUND_DAYS * 24 * 3600 * 1000 && !a.examPaid && a.attempts === 0;
};

export const VIDEO_TYPES = {
  mp4: "video/mp4",
  webm: "video/webm",
  mov: "video/quicktime",
} as const;
export type VideoType = keyof typeof VIDEO_TYPES;
export const MAX_VIDEO_BYTES = 100 * 1024 * 1024; // 100 MB

// A lesson video must really be a video file (check the first bytes, not just the name).
export const videoBytesMatch = (type: VideoType, b: Uint8Array): boolean => {
  if (b.length < 8) return false;
  if (type === "webm") return b[0] === 0x1a && b[1] === 0x45 && b[2] === 0xdf && b[3] === 0xa3;
  // mp4 / mov: an "ftyp" box starts at byte 4
  return b[4] === 0x66 && b[5] === 0x74 && b[6] === 0x79 && b[7] === 0x70;
};

// Files a tutor attaches to a classroom post (private; only enrolled students, the tutor and admins can view them)
export const CLASS_FILE_TYPES = ["mp4", "webm", "mov", "pdf"] as const;
export type ClassFileType = (typeof CLASS_FILE_TYPES)[number];
export const CLASS_PDF_MAX_BYTES = 10 * 1024 * 1024; // 10 MB
export const MAX_POST_ATTACHMENTS = 4;
export const classFileMime = (t: ClassFileType): string => (t === "pdf" ? "application/pdf" : VIDEO_TYPES[t]);

export const CV_TYPES = {
  pdf: "application/pdf",
  doc: "application/msword",
  docx: "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
} as const;
export type CvType = keyof typeof CV_TYPES;
export const MAX_CV_BYTES = 5 * 1024 * 1024;

// A CV must really be the file type it claims (check the first bytes, not just the name).
export const cvBytesMatch = (type: CvType, b: Uint8Array): boolean => {
  if (b.length < 4) return false;
  if (type === "pdf") return b[0] === 0x25 && b[1] === 0x50 && b[2] === 0x44 && b[3] === 0x46; // %PDF
  if (type === "docx") return b[0] === 0x50 && b[1] === 0x4b && b[2] === 0x03 && b[3] === 0x04; // PK zip
  return b[0] === 0xd0 && b[1] === 0xcf && b[2] === 0x11 && b[3] === 0xe0; // legacy Office
};