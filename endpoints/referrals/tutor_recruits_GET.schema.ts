import { apiCall } from "../../helpers/apiCall";

export type TutorRecruitItem = {
  name: string;
  // "tutor" = approved tutor, "applied" = application sent, "member" = joined but not a tutor yet
  stage: "tutor" | "applied" | "member";
  commissionKobo: number;
  sales: number;
  joinedAt: string;
};

export type OutputType = {
  code: string;
  bps: number;
  totalKobo: number;
  items: TutorRecruitItem[];
};

export const getMyTutorRecruits = () => apiCall<OutputType>("GET", "referrals/tutor_recruits");
