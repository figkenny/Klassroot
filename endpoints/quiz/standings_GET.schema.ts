import { z } from "zod";
import { apiCall } from "../../helpers/apiCall";

export const schema = z.object({ competitionId: z.coerce.number().int().positive() });
export type OutputType = {
  stage: string | null;
  rows: { rank: number; name: string; groupNo: number | null; score: number; timeMs: number | null; finished: boolean }[];
};
export const getQuizStandings = (competitionId: number) => apiCall<OutputType>("GET", `quiz/standings?competitionId=${competitionId}`);