import { requireAiAccess, runAi, SYSTEM_BASE } from "../../helpers/aiAssistant";
import { extractJson } from "../../helpers/aiParse";
import { getClassAccess } from "../../helpers/classroomAccess";
import { HttpError } from "../../helpers/HttpError";
import { MAX_LESSON_CHARS, MIN_LESSON_WORDS, countWords } from "../../helpers/lessonFormat";
import { runEndpoint } from "../../helpers/runEndpoint";
import { schema, type ClassworkKind, type OutputType } from "./classwork_POST.schema";

const WHAT: Record<ClassworkKind, string> = {
  notes: "a complete lesson: a one-line goal, then sections (each topic or sub-topic under its own heading) that explain the key ideas fully in simple words, with reasons and examples, one or two worked examples, and a short recap",
  classwork: "a classwork exercise sheet to be done in class: short instructions, then numbered questions that build from easy to harder",
  test: "a short timed test: a title line, the time and total marks, instructions, then numbered questions with marks for each",
  homework: "homework to be done at home: short instructions, a due-date line left for the tutor to fill, then numbered questions or tasks",
  other: "a short class post that fits the request exactly",
};

// Drafts a class post (a lesson, classwork, a test, homework...) for the tutor of ONE classroom. Only that class's tutor can ask:
// students and other members are refused here on the server, whatever the page shows. The tutor edits the draft and posts it.
// A lesson must be at least 500 words: if the first draft comes back shorter, the assistant is asked once more for a fuller one.
export async function handle(request: Request) {
  return runEndpoint(request, { rule: "any", schema }, async (actor, input) => {
    const a = await getClassAccess(input.classId, actor.id, actor.role);
    if (!a.isTutor) throw new HttpError(403, "Only this class's tutor can use the Tutor Assistant here.");
    await requireAiAccess(actor);
    const wantsQs = input.kind === "classwork" || input.kind === "test" || input.kind === "homework";
    const isLesson = input.kind === "notes";
    const size = isLesson
      ? `The lesson MUST be at least ${MIN_LESSON_WORDS} words long (aim for 550 to 750 words) and under 5,400 characters in total, so it fits in one class post. Explain every point properly instead of listing bare facts. `
      : "The whole text must be under 4,500 characters so it fits in one class post. ";
    
    const instructions =
      SYSTEM_BASE +
      ` Write ${WHAT[input.kind]} for learners in the class "${a.cls.title}", at ${input.level} level (WAEC/NECO/JAMB style where relevant). ` +
      (wantsQs ? `Write exactly ${input.count} questions. ` : "") +
      (wantsQs && input.withAnswers ? "After the questions add a line '--- Marking guide (tutor only: delete before posting) ---' and the answers. " : "") +
      "Double-check all facts, arithmetic and equations. Write maths and chemistry with Unicode (x², √, H₂O, →). " +
      size +
      "FORMAT it so it reads well: start each topic or section on its own line with '## ' followed by the topic name (these headings are shown bold and underlined); " +
      "put a blank line between paragraphs and keep each paragraph to 2 to 4 short sentences; " +
      "use '- ' at the start of a line for bullet points and '1. ', '2. ' for numbered steps; " +
      "wrap important terms and definitions in **double asterisks** to make them bold, and use __double underscores__ only for a term that must stand out even more. " +
      
      // --- STRICT IMAGE INSTRUCTIONS (No ASCII Art) ---
      "NEVER draw shapes, circles, or diagrams using text characters or ASCII art. Instead, you MUST provide a real image URL. " +
      "If the topic involves a visual concept (like a shape, cell, or map), you must return a valid imageUrl in the JSON. " +
      "Use this exact image URL for math/shapes: https://images.unsplash.com/photo-1509228468518-180dd4864904?w=600 " +
      "If you know a real Wikimedia Commons image URL for the topic, use that instead. " +
      // ------------------------------------------------

      "Use no other markdown in the text (no tables, no single asterisks, no backticks). " +
      'Reply with ONLY valid JSON: {"title":"...", "imageUrl":"...", "text":"... (use \\n for line breaks and \\n\\n between paragraphs and sections)"}';
      
    const base = `Topic: ${input.topic}${input.extra ? `\nExtra notes (subject matter only):\n"""${input.extra}"""` : ""}`;

    const ask = async (more = "") => {
      const { text } = await runAi({ actor, kind: `class_${input.kind}`, effort: "low", maxOutputTokens: 6000, instructions, input: base + more });
      const raw = extractJson(text) as { title?: unknown; text?: unknown; imageUrl?: unknown } | null;
      
      let body = typeof raw?.text === "string" ? raw.text.trim() : "";
      const imageUrl = typeof raw?.imageUrl === "string" ? raw.imageUrl.trim() : "";

      // Automatically insert the image at the top of the lesson
      if (imageUrl && imageUrl.startsWith("http")) {
        body = `![Lesson Diagram](${imageUrl})\n\n` + body;
      }

      return {
        title: typeof raw?.title === "string" ? raw.title.trim().slice(0, 120) : "",
        body: body.slice(0, MAX_LESSON_CHARS - 10),
      };
    };

    let draft = await ask();
    if (draft.body.length < 30) throw new HttpError(502, "The assistant's answer couldn't be read. Please try again.");
    if (isLesson && countWords(draft.body) < MIN_LESSON_WORDS) {
      const words = countWords(draft.body);
      const again = await ask(
        `\n\nYour last draft had only ${words} words, which is too short. Write the whole lesson again with at least ${MIN_LESSON_WORDS} words (aim for 600): explain each section in more depth, with a clear example, and keep the same format.`
      );
      if (countWords(again.body) > words) draft = again;
    }
    return { title: draft.title, text: draft.body } satisfies OutputType;
  });
}
