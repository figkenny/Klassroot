// Admin: quiz competitions (questions, AI drafts; the running of a competition is added below as it is ported).
import { cleanQuestions, extractJson, shuffleOptions } from "../helpers/aiParse";
import { HttpError } from "../helpers/HttpError";
import { requireAiAccess, runAi, SYSTEM_BASE } from "./ai";
import { C } from "./collections";
import type { Ctx } from "./context";

const LEVEL = {
  state_round: "easy to medium (suitable for the first group round)",
  quarter_final: "medium",
  semi_final: "hard",
  final: "very challenging (for the best students in the final)",
} as const;

// Every question with its right answer. A round's questions lock once students have played it.
export async function quizQuestionList(ctx: Ctx, competitionId: number) {
  const qs = await ctx.fs.query<{ id: number; stage: string; question: string; options: string[]; correctIndex: number }>(C.quizQuestions, { where: [["competitionId", "==", competitionId]], orderBy: [["id", "asc"]], limit: 2000 });
  const stages = Array.from(new Set(qs.map((q) => q.data.stage)));
  const used = await Promise.all(stages.map(async (stage) => (await ctx.fs.query(C.quizAttempts, { where: [["competitionId", "==", competitionId], ["stage", "==", stage]], limit: 1 })).length > 0));
  const locked = new Set(stages.filter((_, i) => used[i]));
  return { questions: qs.map(({ data: q }) => ({ id: q.id, stage: q.stage, question: q.question, options: q.options, correctIndex: q.correctIndex, locked: locked.has(q.stage) })) };
}

// Drafts questions in the same one-per-line format the admin pastes by hand; the admin reviews them before adding.
export async function quizAiDraft(ctx: Ctx, actor: { id: number; role: string }, input: { topic: string; stage: keyof typeof LEVEL; count: number; avoid: string[] }) {
  await requireAiAccess(ctx, actor);
  const { text } = await runAi(ctx, {
    actor, kind: "quiz_questions", maxOutputTokens: 5000,
    instructions:
      SYSTEM_BASE +
      ` Write ${input.count} multiple-choice quiz competition questions at ${LEVEL[input.stage]} difficulty. ` +
      "Each question has exactly 4 short options with exactly one correct answer; wrong options must be plausible but clearly wrong. " +
      "Only ask about facts you are sure of and that do not change over time. Do not use 'all of the above' or 'none of the above'. " +
      'Reply with ONLY valid JSON: {"questions":[{"question":"...","options":["...","...","...","..."],"correctIndex":0}]} where correctIndex is the 0-based position of the correct option.',
    input: `Topic for the questions:\n"""${input.topic}"""` + (input.avoid.length ? `\n\nQuestions already written (do not repeat or closely rephrase any of them):\n${input.avoid.map((a) => `- ${a}`).join("\n")}` : ""),
  });
  const seen = new Set(input.avoid.map((a) => a.toLowerCase().trim()));
  const qs = cleanQuestions(extractJson(text), input.count).filter((q) => !seen.has(q.question.toLowerCase().trim())).map((q) => shuffleOptions(q));
  if (qs.length === 0) throw new HttpError(502, "The assistant's answer couldn't be read. Please try again.");
  const clean = (s: string) => s.replace(/\|/g, "/").replace(/\s+/g, " ").trim();
  return { lines: qs.map((q) => `${clean(q.question)} | ${q.options.map(clean).join(" | ")} | ${q.correctIndex + 1}`).join("\n"), count: qs.length };
}
