import { requireAiAccess, runAi, SYSTEM_BASE } from "../../helpers/aiAssistant";
import { cleanQuestions, extractJson, shuffleOptions } from "../../helpers/aiParse";
import { HttpError } from "../../helpers/HttpError";
import { runEndpoint } from "../../helpers/runEndpoint";
import { schema, type OutputType } from "./quiz_ai_POST.schema";

const LEVEL = {
  state_round: "easy to medium (suitable for the first group round)",
  quarter_final: "medium",
  semi_final: "hard",
  final: "very challenging (for the best students in the final)",
} as const;

// Drafts quiz questions in the same one-per-line format the admin pastes by hand. The admin reviews and edits
// the draft before adding it, so nothing from the AI reaches students unchecked.
export async function handle(request: Request) {
  return runEndpoint(request, { rule: "admin", schema }, async (actor, input) => {
    await requireAiAccess(actor);
    const { text } = await runAi({
      actor,
      kind: "quiz_questions",
      effort: "medium",
      maxOutputTokens: 5000,
      instructions:
        SYSTEM_BASE +
        ` Write ${input.count} multiple-choice quiz competition questions at ${LEVEL[input.stage]} difficulty. ` +
        "Each question has exactly 4 short options with exactly one correct answer; wrong options must be plausible but clearly wrong. " +
        "Only ask about facts you are sure of and that do not change over time. Do not use 'all of the above' or 'none of the above'. " +
        'Reply with ONLY valid JSON: {"questions":[{"question":"...","options":["...","...","...","..."],"correctIndex":0}]} ' +
        "where correctIndex is the 0-based position of the correct option.",
      input:
        `Topic for the questions:\n"""${input.topic}"""` +
        (input.avoid.length ? `\n\nQuestions already written (do not repeat or closely rephrase any of them):\n${input.avoid.map((a) => `- ${a}`).join("\n")}` : ""),
    });
    const seen = new Set(input.avoid.map((a) => a.toLowerCase().trim()));
    const qs = cleanQuestions(extractJson(text), input.count)
      .filter((q) => !seen.has(q.question.toLowerCase().trim()))
      .map((q) => shuffleOptions(q));
    if (qs.length === 0) throw new HttpError(502, "The assistant's answer couldn't be read. Please try again.");
    const clean = (s: string) => s.replace(/\|/g, "/").replace(/\s+/g, " ").trim();
    const lines = qs.map((q) => `${clean(q.question)} | ${q.options.map(clean).join(" | ")} | ${q.correctIndex + 1}`).join("\n");
    return { lines, count: qs.length } satisfies OutputType;
  });
}