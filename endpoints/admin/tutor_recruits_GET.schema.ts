import { z } from "zod";
import { apiCall } from "../../helpers/apiCall";
import type { TutorStage } from "../../helpers/tutorRules";

export const schema = z.object({ filter: z.enum(["applied", "all"]).optional() });

export type InputType = z.infer<typeof schema>;

export type RecruitRow = {
  userId: number;
  name: string;
  email: string;
  joinedAt: string;
  recruiterName: string;
  recruiterEmail: string;
  // none = signed up but has not applied yet
  stage: TutorStage;
  appliedAt: string | null;
  status: string | null;
  // the Tutor Assistant's verdict on the application
  assistant: "approved" | "passed_to_admin" | "waiting" | null;
  assistantNote: string | null;
  trainingPassedAt: string | null;
  feePaidAt: string | null;
  commissionKobo: number;
};

export type OutputType = {
  rows: RecruitRow[];
  counts: { signedUp: number; applied: number; assistantApproved: number; training: number; feeDue: number; active: number; rejected: number };
  commissionKobo: number;
};

export const getAdminTutorRecruits = (filter: "applied" | "all") => apiCall<OutputType>("GET", `admin/tutor_recruits?filter=${filter}`);
