import { z } from "zod";
import { apiCall } from "../../helpers/apiCall";

export const schema = z.object({ classId: z.number().int().positive() });

export type InputType = z.infer<typeof schema>;
export type OutputType = { ok: true };

export const postClassClose = (body: InputType) => apiCall<OutputType>("POST", "class/close", schema.parse(body));