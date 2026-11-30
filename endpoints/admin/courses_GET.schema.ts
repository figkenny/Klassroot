import { apiCall } from "../../helpers/apiCall";

export type AdminCourse = {
  id: number;
  title: string;
  description: string;
  category: string;
  creatorName: string;
  status: string;
  adminNote: string | null;
  priceKobo: number;
  examFeeKobo: number;
  certificateFeeKobo: number;
  passMarkPercent: number;
  lessons: { title: string; content: string; videoUrl: string | null; videoPlayUrl: string | null }[];
  questions: { question: string; options: string[]; correctIndex: number }[];
  createdAt: string;
};
export type OutputType = { items: AdminCourse[] };

export const getAdminCourses = () => apiCall<OutputType>("GET", "admin/courses");