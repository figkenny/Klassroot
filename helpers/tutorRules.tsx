// Pure tutor-onboarding rules (shared by the server, the screens and the automated tests).
//
// The path to teaching:
//   apply -> Tutor Assistant reviews (within 5 minutes, a tentative approval an admin can still revoke) -> approved -> free "Introduction to Desktop Publishing" course
//   -> pass the exam (certificate) -> appointment letter with Klassroot teaching certification -> pay the platform fee
//   -> active: can open paid classes and create courses.
export const TUTOR_FEE_KOBO = 500_000; // ₦5,000
export const TUTOR_REVIEW_DELAY_MS = 0; // the Tutor Assistant looks at an application straight away
export const TUTOR_REVIEW_LIMIT_MS = 5 * 60 * 1000; // promised maximum wait for the Assistant's (tentative) decision
export const TUTOR_ADMIN_WAIT_MS = 10 * 60 * 1000; // if no admin is online this long after the Assistant passes an application on, it is approved on the admin's behalf
export const TUTOR_TRAINING_SETTING = "tutor_training_course_id";

export type TutorStage = "none" | "pending" | "rejected" | "training" | "fee" | "active";

export type StageInput = {
  status: string;
  grandfathered: boolean;
  trainingPassedAt: Date | string | null;
  feePaidAt: Date | string | null;
} | null;

export const tutorStage = (a: StageInput): TutorStage => {
  if (!a) return "none";
  if (a.status === "rejected") return "rejected";
  if (a.status !== "approved") return "pending";
  if (a.grandfathered) return "active"; // tutors approved before the onboarding rules existed
  if (!a.trainingPassedAt) return "training";
  if (!a.feePaidAt) return "fee";
  return "active";
};

// Only fully onboarded tutors can open paid classes, publish courses, upload course videos or sample files.
export const canTeach = (a: StageInput): boolean => tutorStage(a) === "active";

// The tick next to a tutor's name: blue once Klassroot has approved them (still finishing the free course or the platform
// fee), green once the platform fee is paid and they can teach. No tick for members who are not tutors.
export type TutorBadge = "blue" | "green" | null;
export const tutorBadge = (a: StageInput): TutorBadge => {
  const s = tutorStage(a);
  return s === "training" || s === "fee" ? "blue" : s === "active" ? "green" : null;
};

export const APPOINTMENT_ALPHABET = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789";
export const APPOINTMENT_CODE_PATTERN = /^KLR-TA-[A-HJ-NP-Z2-9]{4}-[A-HJ-NP-Z2-9]{4}$/;

export type ApplicationFacts = {
  headline: string;
  bio: string;
  subjects: string;
  experienceYears: number;
  hasCv: boolean;
  previouslyRejected: boolean;
};

// Checks that need no judgement. Returns the reason a person must look at the application, or null when it may go on to the
// Tutor Assistant's read-through. The Assistant can only approve or pass to an admin; it never rejects.
export const precheckApplication = (a: ApplicationFacts): string | null => {
  // a CV is optional, so an application without one is reviewed like any other
  if (a.previouslyRejected) return "A previous application from this person was rejected by an admin, so an admin must look again.";
  if (a.headline.trim().length < 5) return "The headline is too short.";
  if (a.bio.trim().length < 30) return "The bio is too short.";
  if (a.subjects.trim().length < 3) return "No subjects were given.";
  if (a.experienceYears < 0 || a.experienceYears > 60) return "The years of experience look wrong.";
  return null;
};

export type Verdict = { decision: "approve" | "escalate"; reason: string };

// Reads the Assistant's reply. Anything that is not a clear "approve" is treated as "escalate" (a person decides).
export const parseVerdict = (text: string): Verdict => {
  try {
    const start = text.indexOf("{");
    const end = text.lastIndexOf("}");
    if (start >= 0 && end > start) {
      const o = JSON.parse(text.slice(start, end + 1)) as { decision?: unknown; reason?: unknown };
      const reason = typeof o.reason === "string" ? o.reason.replace(/\s+/g, " ").trim().slice(0, 300) : "";
      if (o.decision === "approve") return { decision: "approve", reason: reason || "Details look genuine and complete." };
      return { decision: "escalate", reason: reason || "The Assistant could not be sure." };
    }
  } catch {
    /* fall through */
  }
  return { decision: "escalate", reason: "The Assistant's answer could not be read." };
};
