import { z } from "zod";
import { apiCall } from "../../helpers/apiCall";

export const schema = z.object({});
export type OutputType = { courseId: number };

export const postTrainingStart = () => apiCall<OutputType>("POST", "tutor/training_start", {});
