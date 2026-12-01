import { z } from "zod";
import { apiCall } from "../../helpers/apiCall";

const id = z.number().int().positive();
export const schema = z.discriminatedUnion("action", [
  z.object({ action: z.literal("close_enrolment"), competitionId: id }),
  z.object({ action: z.literal("open_round"), competitionId: id }),
  z.object({ action: z.literal("close_round"), competitionId: id }),
  z.object({ action: z.literal("set_seeded"), competitionId: id, seeded: z.boolean() }),
]);
export type InputType = z.input<typeof schema>;
export type OutputType = { ok: true; message: string };
export const postAdminQuizBracket = (body: InputType) => apiCall<OutputType>("POST", "admin/quiz_bracket", schema.parse(body));