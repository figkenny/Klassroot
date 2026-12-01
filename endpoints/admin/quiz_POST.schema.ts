import { z } from "zod";
import { apiCall } from "../../helpers/apiCall";

const id = z.number().int().positive();
export const schema = z.discriminatedUnion("action", [
  z.object({
    action: z.literal("create"),
    title: z.string().trim().min(3).max(120),
    description: z.string().trim().max(500).default(""),
    entryFeeNaira: z.number().int().min(100).max(1_000_000),
    secondsPerRound: z.number().int().min(30).max(3600).default(300),
    advancePerState: z.number().int().min(1).max(50).default(3),
    groupSize: z.number().int().min(2).max(500).default(10),
    quarterAdvance: z.number().int().min(2).max(200).default(10),
    semiAdvance: z.number().int().min(2).max(50).default(4),
    // knockout competitions: give the best qualifiers byes and the easier draw (on by default)
    seeded: z.boolean().default(true),
  }),
  z.object({ action: z.literal("add_questions"), competitionId: id, stage: z.enum(["state_round", "quarter_final", "semi_final", "final"]), lines: z.string().min(5).max(40000) }),
  z.object({ action: z.literal("open_round"), competitionId: id }),
  z.object({ action: z.literal("close_round"), competitionId: id }),
  z.object({ action: z.literal("cancel"), competitionId: id }),
  z.object({ action: z.literal("delete"), competitionId: id }),
  z.object({ action: z.literal("delete_question"), questionId: id }),
  z.object({ action: z.literal("update_question"), questionId: id, line: z.string().min(5).max(2000) }),
  z.object({
    action: z.literal("update_settings"),
    competitionId: id,
    secondsPerRound: z.number().int().min(30).max(3600),
    groupSize: z.number().int().min(2).max(500),
    advancePerState: z.number().int().min(1).max(50),
    quarterAdvance: z.number().int().min(2).max(200),
    semiAdvance: z.number().int().min(2).max(50),
    seeded: z.boolean().optional(),
  }),
]);
export type InputType = z.input<typeof schema>;
export type OutputType = { ok: true; message: string };
export const postAdminQuiz = (body: InputType) => apiCall<OutputType>("POST", "admin/quiz", schema.parse(body));