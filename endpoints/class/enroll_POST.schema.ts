import { z } from "zod";
import { apiCall } from "../../helpers/apiCall";

export const schema = z.object({ classId: z.number().int().positive(), useKp: z.boolean().optional() });

export type InputType = z.infer<typeof schema>;
export type OutputType = { ok: true };

export const postClassEnroll = (body: InputType) => apiCall<OutputType>("POST", "class/enroll", schema.parse(body));