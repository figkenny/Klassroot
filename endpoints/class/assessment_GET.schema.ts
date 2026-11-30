import { z } from "zod";
import { apiCall } from "../../helpers/apiCall";

export const schema = z.object({ postId: z.coerce.number().int().positive() });

export type InputType = z.infer<typeof schema>;

// What a student sees while taking the exam: the questions and options only. Never the answers.
export type ExamQuestion = { id: number; question: string; options: string[]; marks: number };
// After handing in (and only then): what they chose, whether it was right, the correct answer and the reason for it.
export type ExamReviewItem = ExamQuestion & { chosen: number | null; correct: boolean; correctIndex: number; explanation: string };
// Tutor only (the private marking note is never sent to students).
export type GuideItem = { id: number; position: number; question: string; options: string[]; correctIndex: number; marks: number; note: string; explanation: string };
export type AttemptRow = {
  attemptId: number;
  studentId: number;
  studentName: string;
  status: "in_progress" | "submitted";
  score: number | null;
  total: number | null;
  percent: number | null;
  submittedAt: string | null;
};

export type OutputType = {
  postId: number;
  title: string;
  kind: string;
  timeLimitMinutes: number | null;
  questionCount: number;
  totalMarks: number;
  role: "tutor" | "student";
  status: "not_started" | "in_progress" | "submitted";
  lockedReason?: string; // student, not started: the lesson/classwork/test to finish first
  secondsLeft: number | null; // time left, only while a timed exam is in progress
  questions?: ExamQuestion[]; // student, in progress
  result?: { score: number; total: number; percent: number; submittedAt: string; items: ExamReviewItem[] }; // student, handed in
  guide?: GuideItem[]; // tutor only: questions with the correct answers and marking notes
  attempts?: AttemptRow[]; // tutor only: every student's result
};

export const getClassAssessment = (postId: number) => apiCall<OutputType>("GET", `class/assessment?postId=${postId}`);
