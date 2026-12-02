import { Firestore, platformFetch, type FirebaseEnv } from "./firestore";

// Everything a Worker request needs. Secrets come from Cloudflare (wrangler secret / dashboard), never from the code.
// The part of a Cloudflare R2 bucket the app uses (so tests can use a plain in-memory stand-in).
export type R2Like = {
  put(key: string, value: ArrayBuffer | ReadableStream | string, opts?: { httpMetadata?: { contentType?: string } }): Promise<unknown>;
  get(key: string, opts?: { range?: { offset: number; length?: number } }): Promise<{ body: ReadableStream | null; size: number; httpMetadata?: { contentType?: string } } | null>;
  head(key: string): Promise<{ size: number; httpMetadata?: { contentType?: string } } | null>;
  delete(key: string): Promise<void>;
};

export type Env = FirebaseEnv & {
  FILES?: R2Like; // R2 bucket for uploaded files (binding "FILES" in wrangler.toml)
  REALTIME?: import("./realtime").HubNamespace; // Durable Object for live pushes (binding "REALTIME" in wrangler.toml)
  JWT_SECRET: string;
  FIREBASE_API_KEY?: string; // Firebase "Web API key" (not secret). When set, passwords are checked by Firebase Auth so login fits the Cloudflare Free plan's CPU limit
  PAYSTACK_SECRET_KEY?: string;
  FLUTTERWAVE_SECRET_KEY?: string;
  ADMIN_SETUP_KEY?: string;
  RESEND_API_KEY?: string; // email sending (password reset); see firebase/email.ts
  GEMINI_API_KEY?: string; // Google Gemini (free tier from aistudio.google.com/apikey); used first when set
  ANTHROPIC_API_KEY?: string; // Anthropic alternative; both power the Tutor Assistant and the chat photo check (firebase/ai.ts, moderateMedia.ts)
  OPENAI_API_KEY?: string; // only for the Video studio's pictures (Anthropic has no picture maker); see firebase/adminVideo.ts
  IMAGE_MODEL?: string;
  IMAGE_MODEL_BETTER?: string;
  AI_MODEL?: string; // optional: overrides the model used by the Tutor Assistant (default gemini-3.8-flash with Gemini, claude-haiku-5-5 with Anthropic)
  ANDROID_KEYSTORE_B64?: string; // the Android app signing key (shown only to the admin, firebase/adminOps.ts)
  ANDROID_KEY_PASSWORD?: string;
  MEDIA_CHECK?: string; // set to "off" only to switch the adult-content check off on purpose
  TELEGRAM_BOT_TOKEN?: string; // the Klassroot Telegram bot (firebase/telegram.ts), from @BotFather
  TELEGRAM_CHANNEL?: string; // optional: the channel it posts to daily (@name or id); otherwise the first channel it is made admin of
  TELEGRAM_BOT_USERNAME?: string; // optional: shown as a "talk to the bot" button in channel posts
};

// `fetch` is passed in (instead of used globally) so tests can stand in for Firestore and Paystack.
export type Ctx = { env: Env; fs: Firestore; fetch: typeof fetch };

export const makeCtx = (env: Env, fetchImpl: typeof fetch = platformFetch): Ctx => ({ env, fs: new Firestore(env, fetchImpl), fetch: fetchImpl });
