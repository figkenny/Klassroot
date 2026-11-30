import { z } from "zod";
import { apiCall } from "../../helpers/apiCall";

export const schema = z.object({ code: z.string().trim().min(2).max(20), kind: z.enum(["class", "course", "quiz"]), id: z.number().int().positive() });
export type InputType = z.infer<typeof schema>;
export type OutputType = { recorded: boolean; reason?: string; title?: string };
export const postInviteTouch = (body: InputType) => apiCall<OutputType>("POST", "invite/touch", schema.parse(body));