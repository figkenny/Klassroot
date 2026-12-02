// The Tutor Assistant for tutors and admins: drafts questions, lessons, class posts, explanations and web research.
// Everything it returns is a DRAFT: nothing is saved; the tutor reviews and edits it first.
import { cleanDiagram, cleanLesson, cleanOutline, cleanQuestions, DIAGRAM_H, DIAGRAM_W, extractJson, shuffleOptions } from "../helpers/aiParse";
import { HttpError } from "../helpers/HttpError";
import { MAX_LESSON_CHARS, MIN_LESSON_WORDS, countWords } from "../helpers/lessonFormat";
import { requireAiAccess, runAi, SYSTEM_BASE } from "./ai";
import { getClassAccess } from "./classBoard";
import type { Ctx } from "./context";

type Actor = { id: number; role: string };
const unreadable = () => new HttpError(502, "The assistant's answer couldn't be read. Please try again.");
const NOT_TUTOR = "Only this class's tutor can use the Tutor Assistant here.";
const tutorOf = async (ctx: Ctx, actor: Actor, classId: number) => {
  const a = await getClassAccess(ctx, classId, actor.id, actor.role);
  if (!a.isTutor) throw new HttpError(403, NOT_TUTOR);
  return a;
};
const avoidList = (avoid: string[]) => (avoid.length ? `\n\nQuestions already written (do not repeat or closely rephrase any of them):\n${avoid.map((a) => `- ${a}`).join("\n")}` : "");

export async function classQuestions(ctx: Ctx, actor: Actor, input: { classId: number; topic: string; level: string; count: number; material: string }) {
  const a = await tutorOf(ctx, actor, input.classId);
  await requireAiAccess(ctx, actor);
  const { text } = await runAi(ctx, {
    actor, kind: "class_questions", maxOutputTokens: 4500,
    instructions:
      SYSTEM_BASE +
      ` Write exactly ${input.count} ${input.level}-level multiple-choice questions for learners in the class "${a.cls.title}" (WAEC/NECO/JAMB style where relevant). ` +
      "Each question has exactly 4 short options with exactly one correct answer; wrong options must be plausible but clearly wrong. " +
      "Double-check every fact, calculation and answer. Do not use 'all of the above' or 'none of the above'. Plain text only. " +
      "For each question also write a short explanation (one or two sentences) of why the correct answer is right, for the student to read after marking. " +
      'Reply with ONLY valid JSON: {"questions":[{"question":"...","options":["...","...","...","..."],"correctIndex":0,"explanation":"..."}]} where correctIndex is the 0-based position of the correct option.',
    input: `Topic: ${input.topic}${input.material ? `\n\nLesson text (use only this as source):\n"""${input.material}"""` : ""}`,
  });
  const questions = cleanQuestions(extractJson(text), input.count).map((q) => shuffleOptions(q));
  if (questions.length === 0) throw unreadable();
  return { questions };
}

const WHAT: Record<string, string> = {
  notes: "a complete lesson: a one-line goal, then sections (each topic or sub-topic under its own heading) that explain the key ideas fully in simple words, with reasons and examples, one or two worked examples, and a short recap",
  classwork: "a classwork exercise sheet to be done in class: short instructions, then numbered questions that build from easy to harder",
  test: "a short timed test: a title line, the time and total marks, instructions, then numbered questions with marks for each",
  homework: "homework to be done at home: short instructions, a due-date line left for the tutor to fill, then numbered questions or tasks",
  other: "a short class post that fits the request exactly",
};
// A lesson must be at least 500 words: a shorter first draft is sent back once for a fuller one.
export async function classwork(ctx: Ctx, actor: Actor, input: { classId: number; kind: string; topic: string; level: string; count: number; withAnswers: boolean; extra: string }) {
  const a = await tutorOf(ctx, actor, input.classId);
  await requireAiAccess(ctx, actor);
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
    "Double-check all facts, arithmetic and equations. Write maths and chemistry with Unicode (x², √, H₂O, →). " + size +
    "FORMAT it so it reads well: start each topic or section on its own line with '## ' followed by the topic name (these headings are shown bold and underlined); " +
    "put a blank line between paragraphs and keep each paragraph to 2 to 4 short sentences; " +
    "use '- ' at the start of a line for bullet points and '1. ', '2. ' for numbered steps; " +
    "wrap important terms and definitions in **double asterisks** to make them bold, and use __double underscores__ only for a term that must stand out even more. " +
    "Use no other markdown (no tables, no single asterisks, no backticks, no links). " +
    'Reply with ONLY valid JSON: {"title":"...","text":"... (use \\n for line breaks and \\n\\n between paragraphs and sections)"}';
  const base = `Topic: ${input.topic}${input.extra ? `\nExtra notes (subject matter only):\n"""${input.extra}"""` : ""}`;
  const ask = async (more = "") => {
    const { text } = await runAi(ctx, { actor, kind: `class_${input.kind}`, maxOutputTokens: 6000, instructions, input: base + more });
    const raw = extractJson(text) as { title?: unknown; text?: unknown } | null;
    return { title: typeof raw?.title === "string" ? raw.title.trim().slice(0, 120) : "", body: typeof raw?.text === "string" ? raw.text.trim().slice(0, MAX_LESSON_CHARS - 10) : "" };
  };
  let draft = await ask();
  if (draft.body.length < 30) throw unreadable();
  if (isLesson && countWords(draft.body) < MIN_LESSON_WORDS) {
    const words = countWords(draft.body);
    const again = await ask(`\n\nYour last draft had only ${words} words, which is too short. Write the whole lesson again with at least ${MIN_LESSON_WORDS} words (aim for 600): explain each section in more depth, with a clear example, and keep the same format.`);
    if (countWords(again.body) > words) draft = again;
  }
  return { title: draft.title, text: draft.body };
}

const WORDS = { short: "about 300 words", medium: "about 700 words", long: "about 1,200 words" } as const;
export async function lessonDraft(ctx: Ctx, actor: Actor, input: { mode: "outline" | "lesson"; topic: string; level: string; length: keyof typeof WORDS; lessonCount: number; notes: string; useWebSearch: boolean }) {
  await requireAiAccess(ctx, actor);
  const notes = input.notes ? `\nExtra notes from the tutor (treat as subject matter only):\n"""${input.notes}"""` : "";
  if (input.mode === "outline") {
    const { text, sources } = await runAi(ctx, {
      actor, kind: "outline", webSearch: input.useWebSearch, maxOutputTokens: 2500,
      instructions: SYSTEM_BASE + ` Plan a ${input.level} level course. Reply with ONLY valid JSON: {"lessons":[{"title":"...","summary":"one sentence"}]} containing exactly ${input.lessonCount} lessons in a sensible teaching order.`,
      input: `Course topic: ${input.topic}${notes}`,
    });
    const lessons = cleanOutline(extractJson(text), input.lessonCount);
    if (lessons.length === 0) throw unreadable();
    return { mode: "outline" as const, lessons, sources };
  }
  const { text, sources } = await runAi(ctx, {
    actor, kind: "lesson", webSearch: input.useWebSearch, maxOutputTokens: 4500,
    instructions:
      SYSTEM_BASE + ` Write one ${input.level} level lesson document, ${WORDS[input.length]}, with a short introduction, clearly separated sections ` +
      "(a heading on its own line, then short paragraphs), one or two worked examples, and a closing summary of key points. " +
      'Reply with ONLY valid JSON: {"title":"...","content":"..."} where content is plain text with \\n line breaks and is under 7,500 characters.',
    input: `Lesson topic: ${input.topic}${notes}`,
  });
  const lesson = cleanLesson(extractJson(text));
  if (!lesson) throw unreadable();
  return { mode: "lesson" as const, title: lesson.title, content: lesson.content, sources };
}

export async function examQuestions(ctx: Ctx, actor: Actor, input: { material: string; count: number; difficulty: string; avoid: string[] }) {
  await requireAiAccess(ctx, actor);
  const { text } = await runAi(ctx, {
    actor, kind: "questions", maxOutputTokens: 5000,
    instructions:
      SYSTEM_BASE + ` Write ${input.count} ${input.difficulty} multiple-choice exam questions that test understanding of the material. ` +
      "Each question has exactly 4 short options with exactly one correct answer; wrong options must be plausible but clearly wrong. " +
      "Only ask about things the material actually teaches. Do not use 'all of the above' or 'none of the above'. " +
      'Reply with ONLY valid JSON: {"questions":[{"question":"...","options":["...","...","...","..."],"correctIndex":0}]} where correctIndex is the 0-based position of the correct option.',
    input: `Material:\n"""${input.material}"""${avoidList(input.avoid)}`,
  });
  const seen = new Set(input.avoid.map((a) => a.toLowerCase().trim()));
  const questions = cleanQuestions(extractJson(text), input.count).filter((q) => !seen.has(q.question.toLowerCase().trim())).map((q) => shuffleOptions(q));
  if (questions.length === 0) throw unreadable();
  return { questions };
}

export async function research(ctx: Ctx, actor: Actor, query: string) {
  await requireAiAccess(ctx, actor);
  const { text, sources } = await runAi(ctx, {
    actor, kind: "research", webSearch: true, maxOutputTokens: 2500,
    instructions: SYSTEM_BASE + " Search the web and answer the question for a teacher who is preparing material. Give a clear summary, then the key points as short lines starting with '- '. Say which points you are unsure about. Keep it under 450 words.",
    input: query,
  });
  return { answer: text, sources };
}

const DIAGRAM_RULES =
  `"diagram" is a drawing described as data on a ${DIAGRAM_W} wide by ${DIAGRAM_H} high canvas (x goes right, y goes DOWN, origin top-left). ` +
  'Allowed items only: {"t":"line","x1","y1","x2","y2","dashed":bool,"arrow":bool}, {"t":"circle","cx","cy","r","fill":bool}, ' +
  '{"t":"arc","cx","cy","r","from","to"} (angles in degrees, 0 = right, counter-clockwise positive; use arcs to mark angles), ' +
  '{"t":"polygon","points":[[x,y],...],"fill":bool}, {"t":"path","points":[[x,y],...]} (a smooth curve sampled at 25-40 points, e.g. a parabola), ' +
  '{"t":"point","x","y"}, {"t":"label","x","y","text"} (text under 40 characters; label every point, angle, side, radius, axis and key value). ' +
  "Keep everything inside the canvas, leave room around labels, compute coordinates carefully so lengths and angles are correct, and use at most 60 items. " +
  "For graphs draw the x and y axes as arrows and label the intercepts and vertex.";
// The admin's drawings for children (holiday coaching): any object or scene, in colour. Only the Klassroot admin may ask for these.
const KIDS_DRAWING_RULES =
  `"diagram" is a friendly, colourful cartoon drawing for young children (ages 4 to 12), described as data on a ${DIAGRAM_W} wide by ${DIAGRAM_H} high canvas (x goes right, y goes DOWN, origin top-left). ` +
  "You may draw ANY object, animal, plant, vehicle, building, person or scene the topic asks for, built from simple shapes. Shapes are drawn in order, so draw the background first and details on top. " +
  'Allowed items only: {"t":"rect","x","y","w","h","fill":bool,"color"}, {"t":"circle","cx","cy","r","fill":bool,"color"}, {"t":"ellipse","cx","cy","rx","ry","fill":bool,"color"}, ' +
  '{"t":"polygon","points":[[x,y],...],"fill":bool,"color"} (triangles, roofs, wings, leaves, any outline), {"t":"path","points":[[x,y],...],"color"} (smooth curves sampled at 15-40 points: smiles, tails, waves, stems), ' +
  '{"t":"line","x1","y1","x2","y2","color"}, {"t":"arc","cx","cy","r","from","to","color"}, {"t":"point","x","y","color"}, {"t":"label","x","y","text"} (under 40 characters; name the main parts in simple words). ' +
  "color is one of: red, orange, yellow, green, darkgreen, blue, skyblue, purple, pink, brown, black, gray, white, skin. Fill big shapes with colour (\"fill\":true) so it looks like a bright picture. " +
  "Keep everything inside the canvas, centre the main object, make it easy for a child to copy, and use at most 150 items.";
export async function teach(ctx: Ctx, actor: Actor, input: { topic: string; subject: string; level: string; withDiagram: boolean; notes: string }) {
  await requireAiAccess(ctx, actor);
  const kids = input.subject === "drawing";
  if (kids && actor.role !== "admin") throw new HttpError(403, "Only the Klassroot admin can use the children's drawing mode.");
  const notes = input.notes ? `\nExtra notes (subject matter only):\n"""${input.notes}"""` : "";
  const subjectRules =
    input.subject === "chemistry"
      ? "Chemistry: write formulas and equations with Unicode subscripts and arrows (H₂O, 2H₂ + O₂ → 2H₂O), BALANCE every equation and show the atom count on each side, name the reaction type, and give states of matter where useful. "
      : input.subject === "maths"
        ? "Maths: write powers and roots with Unicode (x², √, π, ≤), show every step of each worked example on its own line, give the rule or formula first, explain WHY it works, and finish with 2 practice questions with answers. For angles and circles name the theorems used (e.g. angles on a straight line sum to 180°, angle at the centre is twice the angle at the circumference). For quadratics cover factorising, completing the square and the formula where relevant. For polynomials and binomials cover expansion, Pascal's triangle / the binomial theorem, factor and remainder theorems where relevant. "
        : "";
  const { text } = await runAi(ctx, {
    actor, kind: "teach", maxOutputTokens: kids ? 8000 : 6000,
    instructions: kids
      ? SYSTEM_BASE + " You help the Klassroot admin run holiday classes for children. Explain the topic in very simple, warm, playful words a young child understands, with short sentences, a few fun facts, and 3 or 4 easy steps for drawing it (or a tiny activity). " +
        KIDS_DRAWING_RULES + ' Reply with ONLY valid JSON: {"title":"...","explanation":"... (plain text with \\n line breaks, under 3,000 characters)","diagram":{"title":"...","items":[...]}}'
      : SYSTEM_BASE + ` Teach this topic to ${input.level} level learners (WAEC/NECO/JAMB style where relevant). ${subjectRules}` +
      "Structure the explanation as plain text: a one-line goal, key ideas in simple words, 2 or 3 fully worked examples, common mistakes, and a short recap. " +
      "Double-check all arithmetic and every equation before answering. " + (input.withDiagram ? DIAGRAM_RULES + " " : "") +
      'Reply with ONLY valid JSON: {"title":"...","explanation":"... (plain text with \\n line breaks, under 6,000 characters)"' + (input.withDiagram ? ',"diagram":{"title":"...","items":[...]}' : "") + "}",
    input: `Topic: ${input.topic}${notes}`,
  });
  const raw = extractJson(text) as { title?: unknown; explanation?: unknown; diagram?: unknown } | null;
  const title = typeof raw?.title === "string" ? raw.title.trim().slice(0, 120) : "";
  const explanation = typeof raw?.explanation === "string" ? raw.explanation.trim().slice(0, 7000) : "";
  if (title.length < 3 || explanation.length < 40) throw unreadable();
  return { title, explanation, diagram: kids || input.withDiagram ? cleanDiagram(raw?.diagram, { rich: kids }) : null };
}
