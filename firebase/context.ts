import { Firestore, type FirebaseEnv } from "./firestore";

// Everything a Worker request needs. Secrets come from Cloudflare (wrangler secret / dashboard), never from the code.
export type Env = FirebaseEnv & {
  JWT_SECRET: string;
  PAYSTACK_SECRET_KEY?: string;
  FLUTTERWAVE_SECRET_KEY?: string;
  ADMIN_SETUP_KEY?: string;
  RESEND_API_KEY?: string; // email sending (password reset); see firebase/email.ts
};

// `fetch` is passed in (instead of used globally) so tests can stand in for Firestore and Paystack.
export type Ctx = { env: Env; fs: Firestore; fetch: typeof fetch };

export const makeCtx = (env: Env, fetchImpl: typeof fetch = fetch): Ctx => ({ env, fs: new Firestore(env, fetchImpl), fetch: fetchImpl });
