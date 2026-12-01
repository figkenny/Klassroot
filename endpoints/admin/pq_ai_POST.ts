import { requireAiAccess, runAi, SYSTEM_BASE } from "../../helpers/aiAssistant";
import { cleanQuestions, extractJson, shuffleOptions } from "../../helpers/aiParse";
import { HttpError } from "../../helpers/HttpError";
import { bodyLabel } from "../../helpers/pastQuestions";
import { runEndpoint } from "../../helpers/runEndpoint";
import { schema, type OutputType } from "./pq_ai_POST.schema";

// Drafts ORIGINAL practice questions in the style of an exam body. They are never saved by this call: the admin
// reviews every question, answer and explanation before adding them to the bank.
export async function handle(request: Request) {
  return runEndpoint(request, { rule: "admin", schema }, async (actor, input) => {
    await requireAiAccess(actor);
    const { text } = await runAi({
      actor,
      kind: "pq_questions",
      effort: "low",
      maxOutputTokens: 6000,
      instructions:
        SYSTEM_BASE +
        ` Write exactly ${input.count} original multiple-choice practice questions in the style of the ${bodyLabel(input.body)} ${input.subject} syllabus in Nigeria. ` +
        "Do NOT copy or recall real past-paper questions word for word; write new questions of the same style and difficulty. " +
        "Each question has exactly 4 short options with exactly one correct answer; wrong options must be plausible but clearly wrong. " +
        "Double-check every fact, calculation and answer. Do not use 'all of the above' or 'none of the above'. Plain text only. " +
        "For each question write a clear explanation (two or three sentences) of why the correct answer is right and, where useful, why a common wrong choice is wrong. " +
        'Reply with ONLY valid JSON: {"questions":[{"question":"...","options":["...","...","...","..."],"correctIndex":0,"explanation":"..."}]} ' +
        "where correctIndex is the 0-based position of the correct option.",
      input: `Subject: ${input.subject}\nTopic: ${input.topic}`,
    });
    const questions = cleanQuestions(extractJson(text), input.count).map((q) => shuffleOptions(q));
    if (questions.length === 0) throw new HttpError(502, "The assistant's answer couldn't be read. Please try again.");
    return { questions } satisfies OutputType;
  });
}
