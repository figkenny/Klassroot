import { apiCall } from "../../helpers/apiCall";

export type TutorApplicationRow = {
  id: number;
  userName: string;
  userEmail: string;
  headline: string;
  bio: string;
  subjects: string;
  experienceYears: number;
  qualifications: string;
  cvName: string;
  cvUrl: string | null;
  status: "pending" | "approved" | "rejected";
  adminNote: string | null;
  createdAt: string;
  // added with tutor onboarding
  stage: "none" | "pending" | "rejected" | "training" | "fee" | "active";
  reviewedByAssistant: boolean;
  assistantDecision: string | null;
  assistantNote: string | null;
  // approved by the Tutor Assistant (or for an admin who was away) and not yet confirmed by an admin
  tentative?: boolean;
  // progress dates (added for the admin progress view)
  grandfathered?: boolean;
  trainingPassedAt?: string | null;
  feePaidAt?: string | null;
  // the platform fee an admin set for this tutor (0 = waived); null/absent = the standard fee
  feeOverrideKobo?: number | null;
  // added with suspensions
  userId: number;
  accountState: "active" | "suspended" | "removed";
  suspendedUntil: string | null;
};

export type OutputType = { items: TutorApplicationRow[] };

export const getAdminTutors = () => apiCall<OutputType>("GET", "admin/tutors");