import { z } from "zod";
import { apiCall } from "../../helpers/apiCall";
import type { PqAttemptView } from "../../helpers/pqTypes";

export const schema = z.object({ id: z.coerce.number().int().positive() });

export type InputType = { id: number };
export type OutputType = PqAttemptView;

export const getPqAttempt = (p: InputType) => apiCall<OutputType>("GET", `pq/attempt?id=${p.id}`);
