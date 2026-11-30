import { z } from "zod";
import { apiCall } from "../../helpers/apiCall";

export const schema = z.object({ competitionId: z.coerce.number().int().positive() });
export type OutputType = {
  questions: { id: number; stage: string; question: string; options: string[]; correctIndex: number; locked: boolean }[];
};
export const getAdminQuizQuestions = (competitionId: number) => apiCall<OutputType>("GET", `admin/quiz_questions?competitionId=${competitionId}`);