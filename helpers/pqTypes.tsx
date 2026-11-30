import type { AttemptScore, PqBody, PqMode } from "./pastQuestions";

export type PqCatalogSubject = { subject: string; count: number; years: number[] };
export type PqCatalogBody = { body: PqBody; subjects: PqCatalogSubject[] };

export type PqAttemptSummary = {
  id: number;
  body: PqBody;
  mode: PqMode;
  subjects: string[];
  total: number;
  correct: number | null; // null while still in progress
  startedAt: string;
  submittedAt: string | null;
};

// A question as the student sees it. The answer and the reason are only sent after the attempt is submitted.
export type PqQuestionView = {
  id: number;
  subject: string;
  year: number | null;
  question: string;
  options: string[];
  correctIndex?: number;
  explanation?: string;
};

export type PqAttemptView = {
  id: number;
  body: PqBody;
  mode: PqMode;
  subjects: string[];
  startedAt: string;
  limitSeconds: number | null;
  secondsLeft: number | null;
  submitted: boolean;
  answers: (number | null)[];
  questions: PqQuestionView[];
  score: AttemptScore | null;
};

// Admin view of a bank question
export type PqBankItem = {
  id: number;
  body: PqBody;
  subject: string;
  year: number | null;
  topic: string;
  school: string;
  question: string;
  options: string[];
  correctIndex: number;
  explanation: string;
  status: "published" | "draft";
};
