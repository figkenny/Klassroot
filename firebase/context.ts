import { Firestore, type FirebaseEnv } from "./firestore";

// Everything a Worker request needs. Secrets come from Cloudflare (wrangler secret / dashboard), never from the code.
export type Env = FirebaseEnv & {
  JWT_SECRET: string;
  PAYSTACK_SECRET_KEY?: string;
  FLUTTERWAVE_SECRET_KEY?: string;
  ADMIN_SETUP_KEY?: string;
};

export type Ctx = { env: Env; fs: Firestore };

export const makeCtx = (env: Env, fetchImpl: typeof fetch = fetch): Ctx => ({ env, fs: new Firestore(env, fetchImpl) });
