import { requireAiAccess, runAi, SYSTEM_BASE } from "../../helpers/aiAssistant";
import { cleanQuestions, extractJson, shuffleOptions } from "../../helpers/aiParse";
import { getClassAccess } from "../../helpers/classroomAccess";
import { HttpError } from "../../helpers/HttpError";
import { runEndpoint } from "../../helpers/runEndpoint";
import { schema, type OutputType } from "./class_questions_POST.schema";

// Drafts auto-marked multiple-choice questions for a classroom exam. Only the class's tutor can ask. The tutor
// reviews every question and answer before the exam is posted.
export async function handle(request: Request) {
  return runEndpoint(request, { rule: "any", schema }, async (actor, input) => {
    const a = await getClassAccess(input.classId, actor.id, actor.role);
    if (!a.isTutor) throw new HttpError(403, "Only this class's tutor can use the Tutor Assistant here.");
    await requireAiAccess(actor);
    const { text } = await runAi({
      actor,
      kind: "class_questions",
      effort: "low",
      maxOutputTokens: 4500,
      instructions:
        SYSTEM_BASE +
        ` Write exactly ${input.count} ${input.level}-level multiple-choice questions for learners in the class "${a.cls.title}" (WAEC/NECO/JAMB style where relevant). ` +
        "Each question has exactly 4 short options with exactly one correct answer; wrong options must be plausible but clearly wrong. " +
        "Double-check every fact, calculation and answer. Do not use 'all of the above' or 'none of the above'. Plain text only. " +
        "For each question also write a short explanation (one or two sentences) of why the correct answer is right, for the student to read after marking. " +
        'Reply with ONLY valid JSON: {"questions":[{"question":"...","options":["...","...","...","..."],"correctIndex":0,"explanation":"..."}]} ' +
        "where correctIndex is the 0-based position of the correct option.",
      input: `Topic: ${input.topic}${input.material ? `\n\nLesson text (use only this as source):\n"""${input.material}"""` : ""}`,
    });
    const questions = cleanQuestions(extractJson(text), input.count).map((q) => shuffleOptions(q));
    if (questions.length === 0) throw new HttpError(502, "The assistant's answer couldn't be read. Please try again.");
    return { questions } satisfies OutputType;
  });
}
