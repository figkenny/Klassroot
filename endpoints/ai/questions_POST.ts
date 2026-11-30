import { requireAiAccess, runAi, SYSTEM_BASE } from "../../helpers/aiAssistant";
import { cleanQuestions, extractJson, shuffleOptions } from "../../helpers/aiParse";
import { HttpError } from "../../helpers/HttpError";
import { runEndpoint } from "../../helpers/runEndpoint";
import { schema, type OutputType } from "./questions_POST.schema";

// Drafts multiple-choice exam questions from lesson text. Output is validated and the options are shuffled; the tutor
// still reviews every question and answer before the exam goes live.
export async function handle(request: Request) {
  return runEndpoint(request, { rule: "any", schema }, async (actor, input) => {
    await requireAiAccess(actor);
    const { text } = await runAi({
      actor,
      kind: "questions",
      effort: "medium",
      maxOutputTokens: 5000,
      instructions:
        SYSTEM_BASE +
        ` Write ${input.count} ${input.difficulty} multiple-choice exam questions that test understanding of the material. ` +
        "Each question has exactly 4 short options with exactly one correct answer; wrong options must be plausible but clearly wrong. " +
        "Only ask about things the material actually teaches. Do not use 'all of the above' or 'none of the above'. " +
        'Reply with ONLY valid JSON: {"questions":[{"question":"...","options":["...","...","...","..."],"correctIndex":0}]} ' +
        "where correctIndex is the 0-based position of the correct option.",
      input:
        `Material:\n"""${input.material}"""` +
        (input.avoid.length ? `\n\nQuestions already written (do not repeat or closely rephrase any of them):\n${input.avoid.map((a) => `- ${a}`).join("\n")}` : ""),
    });
    const seen = new Set(input.avoid.map((a) => a.toLowerCase().trim()));
    const questions = cleanQuestions(extractJson(text), input.count)
      .filter((q) => !seen.has(q.question.toLowerCase().trim()))
      .map((q) => shuffleOptions(q));
    if (questions.length === 0) throw new HttpError(502, "The assistant's answer couldn't be read. Please try again.");
    return { questions } satisfies OutputType;
  });
}