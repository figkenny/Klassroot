import { z } from "zod";
import { apiCall } from "../../helpers/apiCall";

export const schema = z.object({ id: z.coerce.number().int().positive() });

export type InputType = z.infer<typeof schema>;
export type OutputType = {
  id: number;
  title: string;
  description: string;
  category: string;
  priceKobo: number;
  examFeeKobo: number;
  certificateFeeKobo: number;
  passMarkPercent: number;
  maxAttempts: number;
  examMinutes: number;
  status: string;
  lessons: { id: number; title: string; content: string; videoUrl: string; videoKey: string | null }[];
  questions: { id: number; question: string; options: string[]; correctIndex: number }[];
};

export const getCourseForEdit = (id: number) => apiCall<OutputType>("GET", `course/edit?id=${id}`);