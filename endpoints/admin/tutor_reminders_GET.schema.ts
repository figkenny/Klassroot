import { apiCall } from "../../helpers/apiCall";
import type { ReminderStage } from "../../helpers/tutorReminders";

// How many approved tutors are waiting at each onboarding step, and when each reminder was last sent.
export type OutputType = {
  gapDays: number;
  batch: number;
  stages: { stage: ReminderStage; total: number; due: number; names: string[]; lastSentAt: string | null; lastSentCount: number }[];
};

export const getTutorReminders = () => apiCall<OutputType>("GET", "admin/tutor_reminders");
