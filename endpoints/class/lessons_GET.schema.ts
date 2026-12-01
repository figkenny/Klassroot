import { z } from "zod";
import { apiCall } from "../../helpers/apiCall";

export const schema = z.object({ classId: z.coerce.number().int().positive() });

export type InputType = z.infer<typeof schema>;

export type AssessmentSummary = {
  questionCount: number;
  totalMarks: number;
  timeLimitMinutes: number | null;
  // a student's own progress
  myStatus?: "not_started" | "in_progress" | "submitted";
  myScore?: number;
  myTotal?: number;
  // for the tutor: how many students have handed in
  submissions?: number;
  // why a student can't start this yet (the lesson, classwork or test before it is not done)
  lockedReason?: string;
};

export type LessonItem = {
  id: number;
  kind: string; // notes | classwork | test | homework | other
  title: string;
  subject: string;
  topic: string;
  createdAt: string;
  snippet: string;
  commentCount: number;
  // who posted it, and who commented on it (newest first, up to 3)
  authorName?: string;
  commenters?: string[];
  assessment: AssessmentSummary | null;
};

export type OutputType = {
  classTitle: string;
  classSubject: string;
  tutorName: string;
  byKlassroot: boolean;
  startsAt: string;
  durationMinutes: number;
  joinLink: string | null;
  canPost: boolean;
  canComment: boolean;
  isTutor: boolean;
  enrolledCount: number;
  items: LessonItem[];
};

export const getClassLessons = (classId: number) => apiCall<OutputType>("GET", `class/lessons?classId=${classId}`);
