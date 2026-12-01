import { apiCall } from "../../helpers/apiCall";
import type { ClassItem } from "../../helpers/classTypes";

export type { ClassItem };
export type OutputType = { items: ClassItem[] };

export const getClasses = () => apiCall<OutputType>("GET", "class/list");