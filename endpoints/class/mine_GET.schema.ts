import { apiCall } from "../../helpers/apiCall";
import type { ClassItem } from "../../helpers/classTypes";

export type OutputType = {
  learning: ClassItem[];
  teaching: (ClassItem & { earnedKobo: number })[];
};

export const getMyClasses = () => apiCall<OutputType>("GET", "class/mine");