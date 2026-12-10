// The Tutor Assistant's AI calls (replaces @floot/ai). Uses Google Gemini when the secret GEMINI_API_KEY is set (it has a free tier),
// otherwise the Anthropic API with ANTHROPIC_API_KEY. Default models: gemini-3.8-flash / claude-haiku-5-5; set AI_MODEL to change it. Tutors have a daily limit, admins none.
import { AI_DAILY_LIMIT } from "../helpers/aiParse";
import { HttpError } from "../helpers/HttpError";
import { C } from "./collections";
import type { Ctx } from "./context";
import { isApprovedTutor } from "./tutorTraining";

type Actor = { id: number; role: string };
export { SYSTEM_BASE } from "./aiPrompts";

export class AiUnavailableError extends HttpError {
  code = "OUT_OF_CREDITS";
  constructor() { super(503, "AI features are temporarily unavailable. Please contact the app owner."); }
}

export async function requireAiAccess(ctx: Ctx, actor: Actor): Promise<void> {
  const isAdmin = actor.role === "admin";
  if (!isAdmin && !(await isApprovedTutor(ctx, actor.id))) throw new HttpError(403, "The Tutor Assistant is available to approved tutors and admins.");
  if (isAdmin) return;
  const used = await ctx.fs.aggregate(C.aiUsage, { where: [["userId", "==", actor.id], ["createdAt", ">", new Date(Date.now() - 24 * 3600_000)]] }, [{ alias: "n", count: true }]);
  if (used.n >= AI_DAILY_LIMIT.tutor) throw new HttpError(429, `You've reached today's AI limit (${AI_DAILY_LIMIT.tutor} requests). It resets after 24 hours.`);
}

type Block = { type: string; text?: string; citations?: { url?: string }[] };

export const hasAi = (ctx: Ctx) => !!(ctx.env.GEMINI_API_KEY || ctx.env.ANTHROPIC_API_KEY);

type GeminiPart = { text?: string; inlineData?: { mimeType: string; data: string } };

// One Gemini call. `parts` is the user's message (text and/or an image).
async function geminiCall(ctx: Ctx, model: string, a: { system: string; parts: GeminiPart[]; maxTokens: number; webSearch?: boolean }): Promise<Response> {
  return ctx.fetch(`https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(model)}:generateContent`, {
    method: "POST",
    headers: { "content-type": "application/json", "x-goog-api-key": ctx.env.GEMINI_API_KEY as string },
    body: JSON.stringify({
      systemInstruction: { parts: [{ text: a.system }] },
      contents: [{ role: "user", parts: a.parts }],
      // newer models "think" first and that counts against the limit, so leave room for it
      generationConfig: { maxOutputTokens: a.maxTokens + (/2\.5/.test(model) ? 0 : 4000), ...(/2\.5/.test(model) ? { thinkingConfig: { thinkingBudget: 0 } } : {}) },
      // the photo check must be able to look at adult pictures in order to refuse them
      safetySettings: ["HARM_CATEGORY_HARASSMENT", "HARM_CATEGORY_HATE_SPEECH", "HARM_CATEGORY_SEXUALLY_EXPLICIT", "HARM_CATEGORY_DANGEROUS_CONTENT"].map((category) => ({ category, threshold: "BLOCK_NONE" })),
      ...(a.webSearch ? { tools: [{ google_search: {} }] } : {}),
    }),
  });
}

export async function geminiGenerate(ctx: Ctx, a: { system: string; parts: GeminiPart[]; maxTokens: number; webSearch?: boolean }): Promise<{ text: string; sources: string[] }> {
  // When Google says a model is overloaded (503), wait a moment, try again, then try the backup model.
  const models = ctx.env.AI_MODEL ? [ctx.env.AI_MODEL] : ["gemini-3.8-flash", "gemini-flash-latest"];
  let res!: Response;
  outer: for (const model of models) {
    for (let attempt = 0; attempt < 2; attempt++) {
      if (attempt > 0) await new Promise((r) => setTimeout(r, 800));
      res = await geminiCall(ctx, model, a);
      if (res.status !== 503 && res.status !== 500) break outer;
    }
  }
  if (res.status === 429) throw new HttpError(429, a.webSearch
    ? "The assistant or web search is busy or has reached its limit. Try again later, or turn off web search if available."
    : "The assistant is busy. Please wait a minute and try again.");
  if (res.status === 503 || res.status === 500) throw new HttpError(503, "The assistant is very busy right now. Please try again in a minute.");
  if (!res.ok) {
    const detail = String(((await res.json().catch(() => ({}))) as { error?: { message?: string } }).error?.message ?? "").slice(0, 200);
    console.error("gemini call refused", res.status, detail);
    if (res.status === 401 || res.status === 403) throw new AiUnavailableError();
    throw new HttpError(502, `The assistant couldn't finish that (${res.status}${detail ? `: ${detail}` : ""}). Please try again.`);
  }
  const body = (await res.json()) as { candidates?: { content?: { parts?: GeminiPart[] }; groundingMetadata?: { groundingChunks?: { web?: { uri?: string } }[] } }[] };
  const cand = body.candidates?.[0];
  const text = (cand?.content?.parts ?? []).map((p) => p.text ?? "").join("").trim();
  const sources = Array.from(new Set((cand?.groundingMetadata?.groundingChunks ?? []).map((c) => c.web?.uri).filter((u): u is string => typeof u === "string"))).slice(0, 8);
  return { text, sources };
}

// One model call. Returns the text and (when web search was on) the pages it used.
export async function runAi(ctx: Ctx, args: { actor: Actor; kind: string; instructions: string; input: string; webSearch?: boolean; maxOutputTokens?: number }): Promise<{ text: string; sources: string[] }> {
  if (!hasAi(ctx)) throw new AiUnavailableError();
  if (ctx.env.GEMINI_API_KEY) {
    let out: { text: string; sources: string[] };
    try {
      out = await geminiGenerate(ctx, { system: args.instructions, parts: [{ text: args.input }], maxTokens: args.maxOutputTokens ?? 4000, webSearch: args.webSearch });
    } catch (e) {
      if (e instanceof HttpError) throw e;
      console.error("ai call failed", e);
      throw new HttpError(502, "The assistant couldn't finish that. Please try again.");
    }
    if (!out.text) throw new HttpError(502, "The assistant didn't return an answer. Please try again.");
    await ctx.fs.set(`${C.aiUsage}/${crypto.randomUUID().replace(/-/g, "")}`, { userId: args.actor.id, kind: args.kind, createdAt: new Date() }).catch((e) => console.error("ai usage not recorded", e));
    return out;
  }
  let body: { content?: Block[] };
  try {
    const res = await ctx.fetch("https://api.anthropic.com/v1/messages", {
      method: "POST",
      headers: { "content-type": "application/json", "x-api-key": ctx.env.ANTHROPIC_API_KEY as string, "anthropic-version": "2023-06-01" },
      body: JSON.stringify({
        model: ctx.env.AI_MODEL || "claude-haiku-5-5",
        max_tokens: args.maxOutputTokens ?? 4000,
        system: args.instructions,
        messages: [{ role: "user", content: args.input }],
        ...(args.webSearch ? { tools: [{ type: "web_search_20250305", name: "web_search", max_uses: 3 }] } : {}),
      }),
    });
    if (res.status === 429) throw new HttpError(429, "The assistant is busy. Please wait a minute and try again.");
    if (res.status === 402 || res.status === 401 || res.status === 403) throw new AiUnavailableError();
    if (!res.ok) {
      const detail = String(((await res.json().catch(() => ({}))) as { error?: { message?: string } }).error?.message ?? "").slice(0, 200);
      console.error("ai call refused", res.status, detail);
      throw new HttpError(502, `The assistant couldn't finish that (${res.status}${detail ? `: ${detail}` : ""}). Please try again.`);
    }
    body = (await res.json()) as { content?: Block[] };
  } catch (e) {
    if (e instanceof HttpError) throw e;
    console.error("ai call failed", e);
    throw new HttpError(502, "The assistant couldn't finish that. Please try again.");
  }
  const blocks = (body.content ?? []).filter((b) => b.type === "text");
  const text = blocks.map((b) => b.text ?? "").join("").trim();
  if (!text) throw new HttpError(502, "The assistant didn't return an answer. Please try again.");
  const sources = Array.from(new Set(blocks.flatMap((b) => (b.citations ?? []).map((c) => c.url).filter((u): u is string => typeof u === "string")))).slice(0, 8);
  await ctx.fs.set(`${C.aiUsage}/${crypto.randomUUID().replace(/-/g, "")}`, { userId: args.actor.id, kind: args.kind, createdAt: new Date() }).catch((e) => console.error("ai usage not recorded", e));
  return { text, sources };
}
