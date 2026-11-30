import { apiCall } from "../../helpers/apiCall";
import type { TutorStage } from "../../helpers/tutorRules";

export type OutputType = {
  eligible: boolean;
  status: "none" | "pending" | "approved" | "rejected";
  adminNote: string | null;
  application: {
    headline: string;
    bio: string;
    subjects: string;
    experienceYears: number;
    qualifications: string;
    cvName: string;
  } | null;
  // Added with tutor onboarding (older app versions simply ignore these)
  stage: TutorStage;
  canTeach: boolean;
  reviewedByAssistant: boolean;
  reviewNote: string | null;
  reviewDueAt: string | null;
  training: { courseId: number | null; enrolled: boolean; passed: boolean; certificateCode: string | null } | null;
  appointment: { code: string; issuedAt: string } | null;
  fee: { amountKobo: number; paid: boolean; paidAt: string | null };
  balanceKobo: number;
};

export const getTutorStatus = () => apiCall<OutputType>("GET", "tutor/status");
