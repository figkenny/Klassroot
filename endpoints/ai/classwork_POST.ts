import { requireAiAccess, runAi, SYSTEM_BASE } from "../../helpers/aiAssistant";
import { extractJson } from "../../helpers/aiParse";
import { getClassAccess } from "../../helpers/classroomAccess";
import { HttpError } from "../../helpers/HttpError";
import { runEndpoint } from "../../helpers/runEndpoint";
import { schema, type ClassworkKind, type OutputType } from "./classwork_POST.schema";

const WHAT: Record<ClassworkKind, string> = {
  notes: "a complete lesson",
  classwork: "a classwork exercise sheet to be done in class: short instructions, then numbered questions that build from easy to harder",
  test: "a short timed test: a title line, the time and total marks, instructions, then numbered questions with marks for each",
  homework: "homework to be done at home: short instructions, a due-date line left for the tutor to fill, then numbered questions or tasks",
  other: "a short class post that fits the request exactly",
};

export async function handle(request: Request) {
  return runEndpoint(request, { rule: "any", schema }, async (actor, input) => {
    const a = await getClassAccess(input.classId, actor.id, actor.role);
    if (!a.isTutor) throw new HttpError(403, "Only this class's tutor can use the Tutor Assistant here.");
    await requireAiAccess(actor);
    
    const wantsQs = input.kind === "classwork" || input.kind === "test" || input.kind === "homework";
    const isLesson = input.kind === "notes";
    
    // Force strict character limits to prevent timeouts
    const size = isLesson
      ? `The lesson MUST be 550 to 750 words and under 5,400 characters. `
      : "The whole text MUST be under 2,500 characters so it fits in one class post and generates quickly. ";
    
    const instructions =
      SYSTEM_BASE +
      ` Write ${WHAT[input.kind]} for learners in the class "${a.cls.title}", at ${input.level} level. ` +
      (wantsQs ? `Write exactly ${input.count} questions. Keep the questions short. ` : "") +
      // Keep marking guide brief to save time
      (wantsQs && input.withAnswers ? "After the questions, add a line '--- Marking guide ---' and list the answers briefly (e.g., '1. A, 2. B'). " : "") +
      "Double-check all facts and equations. " +
      size +
      "FORMAT: start each section with '## '. Keep paragraphs short. Use '- ' for bullets and '1. ' for numbered steps. Wrap key terms in **bold**. " +
      "NEVER draw shapes using text characters. " +
      'Reply with ONLY valid JSON: {"title":"...", "text":"..."}';
      
    const base = `Topic: ${input.topic}${input.extra ? `\nExtra notes:\n"""${input.extra}"""` : ""}`;

    const ask = async (more = "") => {
      // maxOutputTokens reduced to 2500 to force fast generation
      const { text } = await runAi({ actor, kind: `class_${input.kind}`, effort: "low", maxOutputTokens: 2500, instructions, input: base + more });
      const raw = extractJson(text) as { title?: unknown; text?: unknown } | null;
      
      let body = typeof raw?.text === "string" ? raw.text.trim() : "";

      return {
        title: typeof raw?.title === "string" ? raw.title.trim().slice(0, 120) : "",
        body: body,
      };
    };

    let draft = await ask();
    if (draft.body.length < 30) throw new HttpError(502, "The assistant's answer couldn't be read. Please try again.");
    
    return { title: draft.title, text: draft.body } satisfies OutputType;
  });
}
