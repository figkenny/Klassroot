// Pure course and exam rules (shared by the server, the screens and the automated tests).
export const COURSE_CATEGORIES = [
  "Technology",
  "Business",
  "Education",
  "Health",
  "Skills & Trades",
  "Languages",
  "Arts & Media",
  "Other",
] as const;

export const CERT_CODE_ALPHABET = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789"; // no 0/O/1/I to avoid mistakes
export const CERT_CODE_PATTERN = /^JA-[A-HJ-NP-Z2-9]{4}-[A-HJ-NP-Z2-9]{4}-[A-HJ-NP-Z2-9]{4}$/;

export type GradeQuestion = { id: number; correctIndex: number };
export type GradeAnswer = { questionId: number; choice: number };

// Server-side grading. Unanswered, repeated or invalid answers simply score nothing.
export const gradeExam = (
  questions: GradeQuestion[],
  answers: GradeAnswer[],
  passMarkPercent: number
): { correct: number; total: number; scorePercent: number; passed: boolean } => {
  const chosen = new Map<number, number>();
  for (const a of answers) if (!chosen.has(a.questionId)) chosen.set(a.questionId, a.choice);
  let correct = 0;
  for (const q of questions) if (chosen.get(q.id) === q.correctIndex) correct += 1;
  const total = questions.length;
  const scorePercent = total === 0 ? 0 : Math.floor((correct * 100) / total);
  return { correct, total, scorePercent, passed: total > 0 && scorePercent >= passMarkPercent };
};