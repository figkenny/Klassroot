import { apiCall } from "../../helpers/apiCall";

export type QuizCompetition = {
  id: number;
  title: string;
  description: string;
  entryFeeKobo: number;
  // sponsored quiz: free for students, the sponsor pays the prizes (name shown under the topic)
  sponsored?: boolean;
  sponsorName?: string | null;
  sponsorLogoUrl?: string | null;
  stage: string;
  roundOpen: boolean;
  format: string; // "knockout" (bracket) or "legacy" (older group format)
  seeded: boolean;
  enrolmentClosed: boolean;
  confirmedCount: number | null; // fixed when enrolment closes
  secondsPerRound: number;
  groupSize: number;
  advancePerState: number;
  quarterAdvance: number;
  semiAdvance: number;
  entryCount: number;
  totalCollectedKobo: number;
  poolKobo: number;
  firstKobo: number;
  secondKobo: number;
  thirdKobo: number;
  questionCounts: Record<string, number>;
  mine: null | { groupNo: number | null; active: boolean; finalPosition: number | null; prizeKobo: number; played: string[] };
  winners: { position: number; name: string; state: string; prizeKobo: number }[];
};
export type OutputType = { competitions: QuizCompetition[] };

export const getQuizList = () => apiCall<OutputType>("GET", "quiz/list");