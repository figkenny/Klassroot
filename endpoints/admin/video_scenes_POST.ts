import { runAi, SYSTEM_BASE } from "../../helpers/aiAssistant";
import { extractJson } from "../../helpers/aiParse";
import { HttpError } from "../../helpers/HttpError";
import { runEndpoint } from "../../helpers/runEndpoint";
import { WORDS_PER_SCENE, type VideoScene } from "../../helpers/videoStudioRules";
import { schema, type OutputType } from "./video_scenes_POST.schema";

const clean = (v: unknown, max: number) => (typeof v === "string" ? v.trim().slice(0, max) : "");

// Admin only. Step 2 of the Video studio: writes the scenes of ONE section (what is said, and a picture to draw for each).
export async function handle(request: Request) {
  return runEndpoint(request, { rule: "admin", schema }, async (actor, input) => {
    const section = input.sections[input.index];
    if (!section) throw new HttpError(400, "That section doesn't exist.");
    const last = input.index === input.sections.length - 1;
    const first = input.index === 0;
    const instructions =
      SYSTEM_BASE +
      ` You write the script of a ${input.minutes}-minute ${input.kind} video for Nigerian viewers, one section at a time. ` +
      `Write exactly ${section.scenes} scenes for this section. Each scene has "narration": what the presenter says over that picture, ` +
      `about ${WORDS_PER_SCENE} words (a bit more than ${WORDS_PER_SCENE - 15} and under ${WORDS_PER_SCENE + 15}), in spoken style with no stage directions, and ` +
      `"imagePrompt": a clear description of ONE picture that shows what is being said (who is there, what they do, where). ` +
      "Never ask for words, captions, logos or real people's faces in the picture. Keep each character looking exactly as described. " +
      (first ? "Open with a hook that makes people want to keep watching. " : "Continue smoothly from the earlier part; do not greet the viewer again. ") +
      (last ? (input.kind === "campaign" ? "End with a clear call to action. " : "End with a short recap and an encouraging closing line. ") : "Do not end the whole video here. ") +
      'Reply with ONLY valid JSON: {"scenes":[{"narration":"...","imagePrompt":"..."}]}';
    const material =
      `Video title: ${input.title}\nTopic: ${input.topic}\nTone: ${input.tone}` +
      (input.characters ? `\nCharacters:\n"""${input.characters}"""` : "") +
      (input.ideas ? `\nVideo ideas:\n"""${input.ideas}"""` : "") +
      `\nAll sections: ${input.sections.map((s, i) => `${i + 1}. ${s.title}`).join("; ")}` +
      `\nWrite section ${input.index + 1}: "${section.title}" - ${section.summary}` +
      (input.recap ? `\nWhat was said just before:\n"""${input.recap}"""` : "");
    const { text } = await runAi({ actor, kind: "video_scenes", effort: "low", maxOutputTokens: 5000, instructions, input: material });
    const raw = extractJson(text) as { scenes?: unknown } | null;
    const list = Array.isArray(raw?.scenes) ? (raw.scenes as unknown[]) : [];
    const scenes: VideoScene[] = [];
    for (const item of list) {
      const s = (item ?? {}) as { narration?: unknown; imagePrompt?: unknown };
      const narration = clean(s.narration, 900);
      const imagePrompt = clean(s.imagePrompt, 500);
      if (narration.length >= 20 && imagePrompt.length >= 10) scenes.push({ narration, imagePrompt });
      if (scenes.length >= section.scenes) break;
    }
    if (scenes.length < Math.max(1, Math.ceil(section.scenes / 2))) throw new HttpError(502, "The script for this part couldn't be read. Please try again.");
    return { scenes } satisfies OutputType;
  });
}
