// Pure rules for lesson quizzes, spaced review, outcome progress and tutor samples (shared by the server, the
// screens and the automated tests).

export const DAY_MS = 24 * 60 * 60 * 1000;

// ---------- spaced review ----------
// A missed question comes back after 1 day. Each time it is then answered correctly it comes back after a longer gap
// (3, 7, 14, then 30 days); one more correct answer after that and it counts as mastered. A wrong answer in review sends
// it back to the start of the ladder and it returns after 10 minutes, so it repeats until answered correctly.
export const FIRST_REVIEW_DAYS = 1;
export const RELEARN_MINUTES = 10;
export const CORRECT_INTERVAL_DAYS = [3, 7, 14, 30] as const;

export type Schedule = { box: number; dueAt: Date; mastered: boolean };

export const scheduleAfterMiss = (now: Date): Schedule => ({ box: 0, dueAt: new Date(now.getTime() + FIRST_REVIEW_DAYS * DAY_MS), mastered: false });

export const scheduleAfterReview = (box: number, correct: boolean, now: Date): Schedule => {
  if (!correct) return { box: 0, dueAt: new Date(now.getTime() + RELEARN_MINUTES * 60_000), mastered: false };
  if (box >= CORRECT_INTERVAL_DAYS.length) return { box, dueAt: now, mastered: true };
  return { box: box + 1, dueAt: new Date(now.getTime() + CORRECT_INTERVAL_DAYS[box] * DAY_MS), mastered: false };
};

// ---------- attempts: which one is the latest and which is the best ----------
export type AttemptLite = { id: number; score: number; total: number; submittedAt: string | Date | null };

export function markAttempts<T extends AttemptLite>(attempts: T[]): (T & { isLatest: boolean; isBest: boolean })[] {
  const done = attempts.filter((a) => a.submittedAt !== null && a.total > 0);
  const time = (a: T) => new Date(a.submittedAt as string | Date).getTime();
  const latest = [...done].sort((a, b) => time(b) - time(a) || b.id - a.id)[0];
  const best = [...done].sort((a, b) => b.score / b.total - a.score / a.total || time(b) - time(a) || b.id - a.id)[0];
  return attempts.map((a) => ({ ...a, isLatest: !!latest && a.id === latest.id, isBest: !!best && a.id === best.id }));
}

// ---------- progress toward course outcomes ----------
export const QUIZ_PASS_FRACTION = 0.7;

export type OutcomeProgress = { linked: number; completed: number; percent: number; achieved: boolean };

// An outcome is only measured through the lessons the tutor linked to it. It is "achieved" when every linked lesson is
// finished and every linked lesson that has a quiz has been passed (best result at least 70%).
export function outcomeProgress(linkedLessonIds: number[], completed: Set<number>, quizBest: Map<number, number>): OutcomeProgress {
  const linked = linkedLessonIds.length;
  const done = linkedLessonIds.filter((id) => completed.has(id)).length;
  const quizzesPassed = linkedLessonIds.every((id) => !quizBest.has(id) || (quizBest.get(id) as number) >= QUIZ_PASS_FRACTION);
  return { linked, completed: done, percent: linked === 0 ? 0 : Math.round((done * 100) / linked), achieved: linked > 0 && done === linked && quizzesPassed };
}

// ---------- tutor teaching sample ----------
export const SAMPLE_FILE_TYPES = {
  pdf: { mime: "application/pdf", maxBytes: 10 * 1024 * 1024 },
  mp4: { mime: "video/mp4", maxBytes: 100 * 1024 * 1024 },
  webm: { mime: "video/webm", maxBytes: 100 * 1024 * 1024 },
  mov: { mime: "video/quicktime", maxBytes: 100 * 1024 * 1024 },
} as const;
export type SampleFileType = keyof typeof SAMPLE_FILE_TYPES;

export const pdfBytesMatch = (b: Uint8Array): boolean => b.length >= 4 && b[0] === 0x25 && b[1] === 0x50 && b[2] === 0x44 && b[3] === 0x46;

// Only public https links are accepted for a sample (no plain http, no internal or numeric addresses).
export const validSampleLink = (url: string): boolean => {
  try {
    const u = new URL(url);
    if (u.protocol !== "https:" || u.username || u.password) return false;
    const h = u.hostname.toLowerCase();
    if (!h.includes(".") || h === "localhost" || h.endsWith(".local") || h.endsWith(".internal")) return false;
    if (/^\d{1,3}(\.\d{1,3}){3}$/.test(h) || h.includes(":")) return false;
    return true;
  } catch {
    return false;
  }
};
