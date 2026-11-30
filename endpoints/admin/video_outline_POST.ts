import { runAi, SYSTEM_BASE } from "../../helpers/aiAssistant";
import { extractJson } from "../../helpers/aiParse";
import { HttpError } from "../../helpers/HttpError";
import { runEndpoint } from "../../helpers/runEndpoint";
import { sectionSizes } from "../../helpers/videoStudioRules";
import { schema, type OutputType } from "./video_outline_POST.schema";

const clean = (v: unknown, max: number) => (typeof v === "string" ? v.trim().slice(0, max) : "");

// Admin only. Step 1 of the Video studio: a title, one visual style for the whole video and the section headings.
export async function handle(request: Request) {
  return runEndpoint(request, { rule: "admin", schema }, async (actor, input) => {
    const sizes = sectionSizes(input.minutes);
    const goal =
      input.kind === "educational"
        ? "an educational video that teaches the topic step by step, with a short recap at the end"
        : "a campaign video that gets the audience's attention, tells one clear story and ends with a clear call to action";
    const instructions =
      SYSTEM_BASE +
      ` You plan ${goal} of about ${input.minutes} minutes for Nigerian viewers. ` +
      `Split it into exactly ${sizes.length} sections. ` +
      "Also write ONE 'look': the picture style for the whole video (for example: bright flat illustration, friendly cartoon style, no text in pictures) " +
      "plus a short, concrete description of how each character looks (age, skin tone, clothes, hair) so they look the same in every picture. " +
      'Reply with ONLY valid JSON: {"title":"...","look":"...","sections":[{"title":"...","summary":"one or two sentences on what this section covers"}]}';
    const material =
      `Topic: ${input.topic}\nTone: ${input.tone}` +
      (input.characters ? `\nCharacters:\n"""${input.characters}"""` : "") +
      (input.ideas ? `\nVideo ideas:\n"""${input.ideas}"""` : "");
    const { text } = await runAi({ actor, kind: "video_outline", effort: "low", maxOutputTokens: 2500, instructions, input: material });
    const raw = extractJson(text) as { title?: unknown; look?: unknown; sections?: unknown } | null;
    const list = Array.isArray(raw?.sections) ? (raw.sections as unknown[]) : [];
    const sections = sizes.map((scenes, i) => {
      const s = (list[i] ?? {}) as { title?: unknown; summary?: unknown };
      return { title: clean(s.title, 120) || `Part ${i + 1}`, summary: clean(s.summary, 400), scenes };
    });
    const title = clean(raw?.title, 120);
    if (!title || list.length === 0) throw new HttpError(502, "The assistant's plan couldn't be read. Please try again.");
    return { title, look: clean(raw?.look, 900), sections } satisfies OutputType;
  });
}
