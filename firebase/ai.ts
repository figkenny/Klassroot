// The Tutor Assistant's AI calls (replaces @floot/ai). Uses the Anthropic API with the secret ANTHROPIC_API_KEY.
// Default model claude-haiku-5-5 (fast and low cost); set AI_MODEL to change it. Tutors have a daily limit, admins none.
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

// One model call. Returns the text and (when web search was on) the pages it used.
export async function runAi(ctx: Ctx, args: { actor: Actor; kind: string; instructions: string; input: string; webSearch?: boolean; maxOutputTokens?: number }): Promise<{ text: string; sources: string[] }> {
  if (!ctx.env.ANTHROPIC_API_KEY) throw new AiUnavailableError();
  let body: { content?: Block[] };
  try {
    const res = await ctx.fetch("https://api.anthropic.com/v1/messages", {
      method: "POST",
      headers: { "content-type": "application/json", "x-api-key": ctx.env.ANTHROPIC_API_KEY, "anthropic-version": "2023-06-01" },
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
