// Past Questions and Mock Exams: shared rules for the server, the screens and the automated tests.

export const PQ_BODIES = [
  { key: "waec", label: "WAEC (WASSCE)" },
  { key: "neco", label: "NECO (SSCE)" },
  { key: "jamb", label: "JAMB (UTME)" },
  { key: "post_utme", label: "Post-UTME" },
] as const;
export type PqBody = (typeof PQ_BODIES)[number]["key"];
export const PQ_BODY_KEYS = ["waec", "neco", "jamb", "post_utme"] as const;
export const bodyLabel = (b: string): string => PQ_BODIES.find((x) => x.key === b)?.label ?? b;

export const ENGLISH = "English Language";

// How a full mock exam is set up for each exam body
export const MOCK_CONFIG: Record<PqBody, { perSubject: number; maxSubjects: number; minutesPerQuestion: number; englishRequired: boolean }> = {
  waec: { perSubject: 50, maxSubjects: 1, minutesPerQuestion: 1.2, englishRequired: false },
  neco: { perSubject: 50, maxSubjects: 1, minutesPerQuestion: 1.2, englishRequired: false },
  jamb: { perSubject: 40, maxSubjects: 4, minutesPerQuestion: 0.75, englishRequired: true },
  post_utme: { perSubject: 30, maxSubjects: 4, minutesPerQuestion: 1, englishRequired: false },
};

export const PRACTICE_COUNTS = [10, 20, 40] as const;
export const MIN_QUESTIONS_FOR_ATTEMPT = 5;

export type PqMode = "practice" | "mock";

// Mock exam plan: questions per subject and the time allowed, for the chosen subjects
export const mockPlan = (body: PqBody, subjectCount: number): { perSubject: number; total: number; minutes: number } => {
  const c = MOCK_CONFIG[body];
  const total = c.perSubject * subjectCount;
  return { perSubject: c.perSubject, total, minutes: Math.max(5, Math.round(total * c.minutesPerQuestion)) };
};

export const practiceMinutes = (count: number): number => Math.max(5, Math.round(count * 1));

// Can this subject choice be used for a mock of this exam body? Returns an error message, or null when fine.
export const checkMockSubjects = (body: PqBody, subjects: string[]): string | null => {
  const c = MOCK_CONFIG[body];
  if (subjects.length < 1) return "Choose a subject.";
  if (subjects.length > c.maxSubjects) return `A ${bodyLabel(body)} mock has at most ${c.maxSubjects} subject${c.maxSubjects === 1 ? "" : "s"}.`;
  if (new Set(subjects).size !== subjects.length) return "Each subject can only be chosen once.";
  if (c.englishRequired && !subjects.includes(ENGLISH)) return `${bodyLabel(body)} always includes ${ENGLISH}.`;
  return null;
};

// ── Scoring ─────────────────────────────────────────────────────────────────
export type ScoredQuestion = { subject: string; correctIndex: number };
export type SubjectScore = { subject: string; correct: number; total: number; percent: number };
export type AttemptScore = {
  correct: number;
  total: number;
  percent: number;
  bySubject: SubjectScore[];
  // JAMB style score out of 400 when 4 subjects were taken; null otherwise
  jambScore: number | null;
};

export const scoreAttempt = (questions: ScoredQuestion[], answers: (number | null)[], body: string): AttemptScore => {
  const per = new Map<string, { correct: number; total: number }>();
  let correct = 0;
  questions.forEach((q, i) => {
    const s = per.get(q.subject) ?? { correct: 0, total: 0 };
    s.total += 1;
    if (answers[i] === q.correctIndex) {
      s.correct += 1;
      correct += 1;
    }
    per.set(q.subject, s);
  });
  const bySubject = [...per.entries()].map(([subject, s]) => ({ subject, correct: s.correct, total: s.total, percent: s.total ? Math.round((s.correct / s.total) * 100) : 0 }));
  const total = questions.length;
  const jambScore = body === "jamb" && bySubject.length === 4 ? Math.round(bySubject.reduce((sum, s) => sum + (s.total ? (s.correct / s.total) * 100 : 0), 0)) : null;
  return { correct, total, percent: total ? Math.round((correct / total) * 100) : 0, bySubject, jambScore };
};

// Seconds left on an attempt (null when it isn't timed)
export const secondsLeft = (startedAt: Date | string, limitSeconds: number | null, now: Date = new Date()): number | null => {
  if (limitSeconds === null) return null;
  return Math.max(0, Math.ceil(limitSeconds - (now.getTime() - new Date(startedAt).getTime()) / 1000));
};

export const SUBMIT_GRACE_SECONDS = 30;
// A submission is accepted as-is until the time is up plus a small grace for slow connections
export const withinTime = (startedAt: Date | string, limitSeconds: number | null, now: Date = new Date()): boolean =>
  limitSeconds === null || (now.getTime() - new Date(startedAt).getTime()) / 1000 <= limitSeconds + SUBMIT_GRACE_SECONDS;

export const formatClock = (totalSeconds: number): string => {
  const s = Math.max(0, Math.floor(totalSeconds));
  const h = Math.floor(s / 3600);
  const m = Math.floor((s % 3600) / 60);
  const sec = s % 60;
  const mm = String(m).padStart(2, "0");
  const ss = String(sec).padStart(2, "0");
  return h > 0 ? `${h}:${mm}:${ss}` : `${mm}:${ss}`;
};

// ── Subscription ────────────────────────────────────────────────────────────
export const PQ_PLAN_MONTHS = [1, 3, 12] as const;
export type PqPlanMonths = (typeof PQ_PLAN_MONTHS)[number];
export const DEFAULT_PQ_PRICES: Record<PqPlanMonths, number> = { 1: 100_000, 3: 250_000, 12: 800_000 }; // ₦1,000 / ₦2,500 / ₦8,000
export const planLabel = (months: number): string => (months === 12 ? "1 year" : months === 1 ? "1 month" : `${months} months`);

export const isPlanMonths = (m: number): m is PqPlanMonths => (PQ_PLAN_MONTHS as readonly number[]).includes(m);

// Reads the saved prices (JSON), falling back to the defaults for anything missing or invalid
export const parsePrices = (raw: string | null | undefined): Record<PqPlanMonths, number> => {
  const out = { ...DEFAULT_PQ_PRICES };
  if (!raw) return out;
  try {
    const o = JSON.parse(raw) as Record<string, unknown>;
    for (const m of PQ_PLAN_MONTHS) {
      const v = o[String(m)];
      if (typeof v === "number" && Number.isInteger(v) && v >= 10_000 && v <= 10_000_000) out[m] = v;
    }
  } catch {
    // keep defaults
  }
  return out;
};

// Buying more time adds on to what is left, so renewing early never wastes days
export const subscriptionEnd = (currentExpiry: Date | string | null, months: number, now: Date = new Date()): Date => {
  const cur = currentExpiry ? new Date(currentExpiry) : null;
  const base = cur && cur.getTime() > now.getTime() ? cur : now;
  const d = new Date(base.getTime());
  d.setUTCMonth(d.getUTCMonth() + months);
  return d;
};

// ── Question bank rules ─────────────────────────────────────────────────────
export type BankQuestion = {
  question: string;
  options: string[];
  correctIndex: number;
  explanation: string;
};

// Checks a question before it goes in the bank. Returns an error message, or null when it is fine.
export const checkBankQuestion = (q: BankQuestion): string | null => {
  const question = q.question.trim();
  if (question.length < 5) return "The question is too short.";
  if (question.length > 1500) return "The question is too long.";
  const options = q.options.map((o) => o.trim());
  if (options.length < 2 || options.length > 5) return "Give between 2 and 5 options.";
  if (options.some((o) => o.length === 0 || o.length > 400)) return "Every option needs some text (up to 400 characters).";
  if (new Set(options.map((o) => o.toLowerCase())).size !== options.length) return "Two options are the same.";
  if (!Number.isInteger(q.correctIndex) || q.correctIndex < 0 || q.correctIndex >= options.length) return "Mark which option is correct.";
  if (q.explanation.length > 1500) return "The explanation is too long.";
  return null;
};

// Turns pasted lines into questions. One question per line, parts separated by | (or a tab):
//   question | option A | option B | option C | option D | correct letter (A-E) | explanation
// Lines that can't be read are reported with their line number.
export const parseQuestionLines = (text: string): { questions: BankQuestion[]; errors: string[] } => {
  const questions: BankQuestion[] = [];
  const errors: string[] = [];
  text.split(/\r?\n/).forEach((raw, idx) => {
    const line = raw.trim();
    if (!line) return;
    const parts = (line.includes("|") ? line.split("|") : line.split("\t")).map((p) => p.trim());
    if (parts.length < 4) {
      errors.push(`Line ${idx + 1}: needs a question, at least 2 options, and the correct letter.`);
      return;
    }
    // the correct letter is the first lone letter A-E after the question and two options; the explanation follows it
    let letterAt = -1;
    for (let i = 3; i < parts.length; i++) {
      if (/^[A-Ea-e]$/.test(parts[i])) {
        letterAt = i;
        break;
      }
    }
    if (letterAt < 0) {
      errors.push(`Line ${idx + 1}: couldn't find the correct letter (A to E).`);
      return;
    }
    const letter = parts[letterAt].toUpperCase();
    const correctIndex = letter.charCodeAt(0) - 65;
    const q: BankQuestion = {
      question: parts[0],
      options: parts.slice(1, letterAt),
      correctIndex,
      explanation: parts.slice(letterAt + 1).join(" | ").trim(),
    };
    const problem = checkBankQuestion(q);
    if (problem) errors.push(`Line ${idx + 1}: ${problem}`);
    else questions.push(q);
  });
  return { questions, errors };
};
