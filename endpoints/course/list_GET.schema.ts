import { apiCall } from "../../helpers/apiCall";
import type { CourseCard } from "../../helpers/courseTypes";

export type { CourseCard };
export type OutputType = { items: CourseCard[] };

export const getCourses = () => apiCall<OutputType>("GET", "course/list");