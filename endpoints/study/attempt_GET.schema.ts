import { z } from "zod";
import { apiCall } from "../../helpers/apiCall";
import type { lessonAttemptDetail } from "../../helpers/study";

export const schema = z.object({ id: z.coerce.number().int().positive() });
export type InputType = z.infer<typeof schema>;
export type OutputType = Awaited<ReturnType<typeof lessonAttemptDetail>>;
export const getQuizAttempt = (id: number) => apiCall<OutputType>("GET", `study/attempt?id=${id}`);