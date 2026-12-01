// Admin: the Video studio (plan, script, pictures, upload, publish as a news post).
import { extractJson } from "../helpers/aiParse";
import { HttpError } from "../helpers/HttpError";
import { MAX_VIDEO_BYTES, WORDS_PER_SCENE, sectionSizes, type VideoScene } from "../helpers/videoStudioRules";
import { runAi, AiUnavailableError, SYSTEM_BASE } from "./ai";
import { auditWrite } from "./audit";
import { C } from "./collections";
import type { Ctx } from "./context";
import { nextNumericId } from "./counters";
import { getInfo, publicUrl, uploadSlot } from "./storage";

type Actor = { id: number; role: string };
const clean = (v: unknown, max: number) => (typeof v === "string" ? v.trim().slice(0, max) : "");

type Brief = { kind: string; minutes: number; topic: string; characters: string; ideas: string; tone: string };
const material = (b: Brief) => `Topic: ${b.topic}\nTone: ${b.tone}` + (b.characters ? `\nCharacters:\n"""${b.characters}"""` : "") + (b.ideas ? `\nVideo ideas:\n"""${b.ideas}"""` : "");

// Step 1: a title, one visual style for the whole video and the section headings.
export async function videoOutline(ctx: Ctx, actor: Actor, input: Brief) {
  const sizes = sectionSizes(input.minutes);
  const goal = input.kind === "educational" ? "an educational video that teaches the topic step by step, with a short recap at the end" : "a campaign video that gets the audience's attention, tells one clear story and ends with a clear call to action";
  const { text } = await runAi(ctx, {
    actor, kind: "video_outline", maxOutputTokens: 2500,
    instructions:
      SYSTEM_BASE + ` You plan ${goal} of about ${input.minutes} minutes for Nigerian viewers. Split it into exactly ${sizes.length} sections. ` +
      "Also write ONE 'look': the picture style for the whole video (for example: bright flat illustration, friendly cartoon style, no text in pictures) " +
      "plus a short, concrete description of how each character looks (age, skin tone, clothes, hair) so they look the same in every picture. " +
      'Reply with ONLY valid JSON: {"title":"...","look":"...","sections":[{"title":"...","summary":"one or two sentences on what this section covers"}]}',
    input: material(input),
  });
  const raw = extractJson(text) as { title?: unknown; look?: unknown; sections?: unknown } | null;
  const list = Array.isArray(raw?.sections) ? (raw.sections as unknown[]) : [];
  const sections = sizes.map((scenes, i) => {
    const s = (list[i] ?? {}) as { title?: unknown; summary?: unknown };
    return { title: clean(s.title, 120) || `Part ${i + 1}`, summary: clean(s.summary, 400), scenes };
  });
  const title = clean(raw?.title, 120);
  if (!title || list.length === 0) throw new HttpError(502, "The assistant's plan couldn't be read. Please try again.");
  return { title, look: clean(raw?.look, 900), sections };
}

// Step 2: the scenes of ONE section (what is said, and a picture to draw for each).
export async function videoScenes(ctx: Ctx, actor: Actor, input: Brief & { title: string; look: string; sections: { title: string; summary: string; scenes: number }[]; index: number; recap: string }) {
  const section = input.sections[input.index];
  if (!section) throw new HttpError(400, "That section doesn't exist.");
  const last = input.index === input.sections.length - 1, first = input.index === 0;
  const { text } = await runAi(ctx, {
    actor, kind: "video_scenes", maxOutputTokens: 5000,
    instructions:
      SYSTEM_BASE + ` You write the script of a ${input.minutes}-minute ${input.kind} video for Nigerian viewers, one section at a time. ` +
      `Write exactly ${section.scenes} scenes for this section. Each scene has "narration": what the presenter says over that picture, ` +
      `about ${WORDS_PER_SCENE} words (a bit more than ${WORDS_PER_SCENE - 15} and under ${WORDS_PER_SCENE + 15}), in spoken style with no stage directions, and ` +
      `"imagePrompt": a clear description of ONE picture that shows what is being said (who is there, what they do, where). ` +
      "Never ask for words, captions, logos or real people's faces in the picture. Keep each character looking exactly as described. " +
      (first ? "Open with a hook that makes people want to keep watching. " : "Continue smoothly from the earlier part; do not greet the viewer again. ") +
      (last ? (input.kind === "campaign" ? "End with a clear call to action. " : "End with a short recap and an encouraging closing line. ") : "Do not end the whole video here. ") +
      'Reply with ONLY valid JSON: {"scenes":[{"narration":"...","imagePrompt":"..."}]}',
    input:
      `Video title: ${input.title}\n` + material(input) +
      `\nAll sections: ${input.sections.map((s, i) => `${i + 1}. ${s.title}`).join("; ")}` +
      `\nWrite section ${input.index + 1}: "${section.title}" - ${section.summary}` + (input.recap ? `\nWhat was said just before:\n"""${input.recap}"""` : ""),
  });
  const raw = extractJson(text) as { scenes?: unknown } | null;
  const list = Array.isArray(raw?.scenes) ? (raw.scenes as unknown[]) : [];
  const scenes: VideoScene[] = [];
  for (const item of list) {
    const s = (item ?? {}) as { narration?: unknown; imagePrompt?: unknown };
    const narration = clean(s.narration, 900), imagePrompt = clean(s.imagePrompt, 500);
    if (narration.length >= 20 && imagePrompt.length >= 10) scenes.push({ narration, imagePrompt });
    if (scenes.length >= section.scenes) break;
  }
  if (scenes.length < Math.max(1, Math.ceil(section.scenes / 2))) throw new HttpError(502, "The script for this part couldn't be read. Please try again.");
  return { scenes };
}

// Step 3: the picture for ONE scene. Anthropic cannot draw pictures, so this uses the OpenAI images API (secret OPENAI_API_KEY).
// Without that secret the studio's picture step answers "not connected"; the plan and script steps still work.
export async function videoImage(ctx: Ctx, actor: Actor, input: { prompt: string; look: string; better: boolean }) {
  if (!ctx.env.OPENAI_API_KEY) throw new AiUnavailableError();
  const prompt = `${input.prompt}\n\nPicture style and characters (keep identical in every picture): ${input.look || "bright, friendly illustration"}.\nWide cinematic frame. No text, letters, captions, logos or watermarks anywhere in the picture.`;
  let b64: string | undefined;
  try {
    const res = await ctx.fetch("https://api.openai.com/v1/images/generations", {
      method: "POST",
      headers: { "content-type": "application/json", authorization: `Bearer ${ctx.env.OPENAI_API_KEY}` },
      body: JSON.stringify({ model: input.better ? ctx.env.IMAGE_MODEL_BETTER || "gpt-image-1" : ctx.env.IMAGE_MODEL || "gpt-image-1", prompt, size: "1536x1024", quality: input.better ? "medium" : "low", output_format: "jpeg", n: 1 }),
    });
    if (res.status === 429) throw new HttpError(429, "The picture maker is busy. Please wait a minute and try again.");
    if (res.status === 401 || res.status === 402 || res.status === 403) throw new AiUnavailableError();
    if (!res.ok) throw new Error(`image ${res.status}`);
    b64 = ((await res.json()) as { data?: { b64_json?: string }[] }).data?.[0]?.b64_json;
  } catch (e) {
    if (e instanceof HttpError) throw e;
    console.error("video image failed", e);
    throw new HttpError(502, "That picture couldn't be drawn (it may have been blocked). Try again or reword the scene.");
  }
  if (!b64) throw new HttpError(502, "The picture couldn't be drawn. Please try again.");
  await ctx.fs.set(`${C.aiUsage}/${crypto.randomUUID().replace(/-/g, "")}`, { userId: actor.id, kind: "video_image", createdAt: new Date() }).catch(() => undefined);
  return { dataUrl: `data:image/jpeg;base64,${b64}`, credits: 0 };
}

export async function videoUploadSlot(ctx: Ctx, sizeBytes: number) {
  const videoKey = `studio/${crypto.randomUUID()}.mp4`;
  const res = await uploadSlot(ctx, { visibility: "public", filename: videoKey, contentType: "video/mp4", sizeBytes });
  if (!res.ok) throw new HttpError(500, "Could not start the upload. Please try again.");
  return { presignedUrl: res.presignedUrl, headers: res.headers, videoKey };
}

// Posts an uploaded studio video as an announcement (everyone sees it under News).
export async function publishVideo(ctx: Ctx, actor: Actor, input: { videoKey: string; title: string; body: string; category: string; pinned: boolean; imageUrl?: string }) {
  const info = await getInfo(ctx, { visibility: "public", filename: input.videoKey });
  if (!info.exists) throw new HttpError(400, "The video didn't finish uploading. Please try again.");
  if (info.sizeBytes > MAX_VIDEO_BYTES) throw new HttpError(400, "That video is too large.");
  const url = publicUrl(input.videoKey);
  const image = input.imageUrl && (input.imageUrl.startsWith("/_cdn/") || input.imageUrl.startsWith("/_api/files/public/") || input.imageUrl.startsWith("https://")) ? input.imageUrl : null;
  const now = new Date();
  const id = await ctx.fs.transaction(async (tx) => {
    const n = await nextNumericId(tx, "newsPosts");
    tx.write({ type: "set", path: `${C.newsPosts}/${n}`, mustNotExist: true, data: { id: n, title: input.title, body: input.body, category: input.category, pinned: input.pinned, published: true, imageUrl: image, videoUrl: url, createdBy: actor.id, publishedAt: now, createdAt: now, updatedAt: now } });
    tx.write(auditWrite({ actorId: actor.id, action: "news.video_published", targetType: "news", targetId: n, detail: input.title }));
    return n;
  });
  return { id, url };
}
