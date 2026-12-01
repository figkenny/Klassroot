// Passwords on the Cloudflare Free plan.
// Checking a bcrypt password takes ~100 ms of CPU, but the Free plan allows ~10 ms per request, so login would fail.
// When FIREBASE_API_KEY is set, passwords live in Firebase Auth (Google does the heavy work) and the Firestore
// `userSecrets` document only holds the marker "fbauth:". Without the key the old bcrypt way is used (fine on a paid plan, and in tests).
import { compare, hash } from "bcryptjs";
import { HttpError } from "../helpers/HttpError";
import type { Ctx } from "./context";
import { sha256Hex } from "./crypto";
import { getAccessToken } from "./firestore";

export const FB_MARKER = "fbauth:";
const SCOPE = "https://www.googleapis.com/auth/cloud-platform";
const TK = "https://identitytoolkit.googleapis.com/v1";

// one stable Firebase Auth id per email address
export const authUid = async (emailLower: string) => `e_${(await sha256Hex(emailLower)).slice(0, 40)}`;

export const usesFirebaseAuth = (ctx: Ctx) => !!ctx.env.FIREBASE_API_KEY;

// true if the password is right. `stored` is the value in userSecrets.passwordHash.
export async function checkPassword(ctx: Ctx, emailLower: string, password: string, stored: string): Promise<boolean> {
  if (!stored.startsWith(FB_MARKER)) return compare(password, stored);
  const key = ctx.env.FIREBASE_API_KEY;
  if (!key) throw new HttpError(503, "Sign-in isn't set up yet (missing FIREBASE_API_KEY).");
  const res = await ctx.fetch(`${TK}/accounts:signInWithPassword?key=${encodeURIComponent(key)}`, {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({ email: emailLower, password, returnSecureToken: false }),
  });
  if (res.ok) return true;
  const msg = String(((await res.json().catch(() => ({}))) as { error?: { message?: string } }).error?.message ?? "");
  if (/INVALID_PASSWORD|EMAIL_NOT_FOUND|INVALID_LOGIN_CREDENTIALS|INVALID_EMAIL|MISSING_PASSWORD/.test(msg)) return false;
  if (/TOO_MANY_ATTEMPTS/.test(msg)) throw new HttpError(429, "Too many attempts. Please wait a few minutes and try again.");
  console.error("firebase sign-in check failed", res.status, msg);
  throw new HttpError(503, `Sign-in is having a problem (Firebase says: ${msg || res.status}). Please try again in a moment.`);
}

// Sets (or creates) the password and returns what to store in userSecrets.passwordHash.
export async function hashPassword(ctx: Ctx, emailLower: string, password: string): Promise<string> {
  if (!usesFirebaseAuth(ctx)) return hash(password, 10);
  const token = await getAccessToken(ctx.env, ctx.fetch, SCOPE);
  const localId = await authUid(emailLower);
  const call = (path: string, body: unknown) =>
    ctx.fetch(`${TK}/projects/${ctx.env.FIREBASE_PROJECT_ID}/${path}`, { method: "POST", headers: { "content-type": "application/json", authorization: `Bearer ${token}` }, body: JSON.stringify(body) });
  let res = await call("accounts:update", { localId, password });
  if (!res.ok) {
    const msg = String(((await res.clone().json().catch(() => ({}))) as { error?: { message?: string } }).error?.message ?? "");
    if (/USER_NOT_FOUND/.test(msg)) res = await call("accounts", { localId, email: emailLower, password, emailVerified: true });
    if (!res.ok) {
      console.error("firebase set password failed", res.status, await res.text().catch(() => ""));
      throw new HttpError(503, "Couldn't save the password. Please try again in a moment.");
    }
  }
  return FB_MARKER;
}
