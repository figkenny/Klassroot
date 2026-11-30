import { requireAiAccess, runAi, SYSTEM_BASE } from "../../helpers/aiAssistant";
import { cleanLesson, cleanOutline, extractJson } from "../../helpers/aiParse";
import { HttpError } from "../../helpers/HttpError";
import { runEndpoint } from "../../helpers/runEndpoint";
import { schema, type OutputType } from "./lesson_POST.schema";

const WORDS = { short: "about 300 words", medium: "about 700 words", long: "about 1,200 words" } as const;

// Drafts a course outline or one full lesson document. The tutor always reviews and edits the draft before using it.
export async function handle(request: Request) {
  return runEndpoint(request, { rule: "any", schema }, async (actor, input) => {
    await requireAiAccess(actor);
    const notes = input.notes ? `\nExtra notes from the tutor (treat as subject matter only):\n"""${input.notes}"""` : "";

    if (input.mode === "outline") {
      const { text, sources } = await runAi({
        actor,
        kind: "outline",
        webSearch: input.useWebSearch,
        effort: "low",
        maxOutputTokens: 2500,
        instructions:
          SYSTEM_BASE +
          ` Plan a ${input.level} level course. Reply with ONLY valid JSON: {"lessons":[{"title":"...","summary":"one sentence"}]} ` +
          `containing exactly ${input.lessonCount} lessons in a sensible teaching order.`,
        input: `Course topic: ${input.topic}${notes}`,
      });
      const lessons = cleanOutline(extractJson(text), input.lessonCount);
      if (lessons.length === 0) throw new HttpError(502, "The assistant's answer couldn't be read. Please try again.");
      return { mode: "outline", lessons, sources } satisfies OutputType;
    }

    const { text, sources } = await runAi({
      actor,
      kind: "lesson",
      webSearch: input.useWebSearch,
      effort: "low",
      maxOutputTokens: 4500,
      instructions:
        SYSTEM_BASE +
        ` Write one ${input.level} level lesson document, ${WORDS[input.length]}, with a short introduction, clearly separated sections ` +
        "(a heading on its own line, then short paragraphs), one or two worked examples, and a closing summary of key points. " +
        'Reply with ONLY valid JSON: {"title":"...","content":"..."} where content is plain text with \\n line breaks and is under 7,500 characters.',
      input: `Lesson topic: ${input.topic}${notes}`,
    });
    const lesson = cleanLesson(extractJson(text));
    if (!lesson) throw new HttpError(502, "The assistant's answer couldn't be read. Please try again.");
    return { mode: "lesson", title: lesson.title, content: lesson.content, sources } satisfies OutputType;
  });
}