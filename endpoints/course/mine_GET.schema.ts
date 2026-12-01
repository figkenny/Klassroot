import { apiCall } from "../../helpers/apiCall";

export type LearningItem = {
  courseId: number;
  title: string;
  category: string;
  lessonsDone: number;
  lessonsTotal: number;
  passed: boolean;
  certificateCode: string | null;
  certificateUnlocked: boolean;
};
export type TeachingItem = {
  id: number;
  title: string;
  status: string;
  adminNote: string | null;
  enrolled: number;
  earnedKobo: number;
};
export type OutputType = { learning: LearningItem[]; teaching: TeachingItem[] };

export const getMyCourses = () => apiCall<OutputType>("GET", "course/mine");