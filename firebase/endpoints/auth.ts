import { HttpError } from "../../helpers/HttpError";
import superjson from "superjson";
import { blockedMessage } from "../../helpers/accountStatus";
import type { User } from "../../helpers/User";
import { schema as loginSchema } from "../../endpoints/auth/login_with_password_POST.schema";
import { getServerUserSession, type SessionDoc, type UserDoc } from "../auth";
import { C, id as docId } from "../collections";
import type { Ctx } from "../context";
import { checkPassword } from "../passwords";
import { NotAuthenticatedError, SessionExpirationSeconds, clearSessionCookie, randomSessionId, readSessionCookie, writeSessionCookie } from "../session";

const LIMIT = { maxFailed: 5, windowMinutes: 15 } as const;
const json = (body: unknown, status = 200) => new Response(superjson.stringify(body), { status, headers: { "Content-Type": "application/json" } });

type AttemptDoc = { failed: number; lastFailedAt: Date };
type SecretDoc = { passwordHash: string };

// POST /_api/auth/login_with_password
export async function login(request: Request, ctx: Ctx): Promise<Response> {
  try {
    const { email, password } = loginSchema.parse(superjson.parse(await request.text()));
    const emailLower = email.trim().toLowerCase();
    const attemptPath = `${C.loginAttempts}/${docId.emailKey(emailLower)}`;
    const now = new Date();

    // Too many wrong passwords recently? (the counter starts again once the lock-out time has passed)
    const attempts = await ctx.fs.get<AttemptDoc>(attemptPath);
    if (attempts && attempts.data.failed >= LIMIT.maxFailed) {
      const lockEnd = attempts.data.lastFailedAt.getTime() + LIMIT.windowMinutes * 60_000;
      if (now.getTime() < lockEnd) {
        const mins = Math.ceil((lockEnd - now.getTime()) / 60_000);
        return json({ message: `Too many failed login attempts. Account locked for ${mins} more minutes.` }, 429);
      }
    }

    const found = await ctx.fs.query<UserDoc>(C.users, { where: [["emailLower", "==", emailLower]], limit: 1 });
    const userDoc = found[0];
    const secret = userDoc ? await ctx.fs.get<SecretDoc>(`${C.userSecrets}/${userDoc.data.id}`) : null;
    const valid = !!userDoc && !!secret && (await checkPassword(ctx, emailLower, password, secret.data.passwordHash));

    if (!valid) {
      // counted in one transaction so two wrong passwords at the same moment are both counted
      await ctx.fs.transaction(async (tx) => {
        const cur = await tx.get<AttemptDoc>(attemptPath);
        const stale = !cur || now.getTime() - cur.data.lastFailedAt.getTime() > LIMIT.windowMinutes * 60_000;
        tx.write({ type: "set", path: attemptPath, data: { failed: stale ? 1 : cur.data.failed + 1, lastFailedAt: now } });
      });
      return json({ message: "Invalid email or password" }, 401);
    }

    const u = userDoc.data;
    // only someone who knows the password is told why they are blocked
    const blocked = blockedMessage({ suspendedUntil: u.suspendedUntil, removedAt: u.removedAt, suspensionReason: u.suspensionReason });
    if (blocked) return json({ message: blocked }, 403);

    const sessionId = randomSessionId();
    const session: SessionDoc = { userId: u.id, createdAt: now, lastAccessed: now, expiresAt: new Date(now.getTime() + SessionExpirationSeconds * 1000) };
    await ctx.fs.commit([
      { type: "set", path: `${C.sessions}/${sessionId}`, data: session, mustNotExist: true },
      { type: "delete", path: attemptPath },
    ]);

    const user: User = { id: u.id, email: u.email, avatarUrl: u.avatarUrl ?? null, displayName: u.displayName, role: u.role };
    const res = json({ user });
    await writeSessionCookie(res, { id: sessionId, createdAt: now.getTime(), lastAccessed: now.getTime() }, ctx.env.JWT_SECRET);
    return res;
  } catch (e) {
    console.error("login failed", e);
    if (e instanceof HttpError) return json({ message: e.message }, e.status);
    // say what kind of problem it was, so a set-up mistake can be found without log files
    const why = e instanceof Error ? e.message.slice(0, 160) : "";
    return json({ message: why ? `Authentication failed (${why})` : "Authentication failed" }, 400);
  }
}

// GET /_api/auth/session
export async function session(request: Request, ctx: Ctx): Promise<Response> {
  try {
    const { user, session: s } = await getServerUserSession(request, ctx);
    const res = json({ user: { id: user.id, email: user.email, displayName: user.displayName, avatarUrl: user.avatarUrl, role: user.role } satisfies User });
    await writeSessionCookie(res, s, ctx.env.JWT_SECRET);
    return res;
  } catch (e) {
    if (e instanceof NotAuthenticatedError) return json({ error: "Not authenticated" }, 401);
    console.error("Session validation error:", e);
    return json({ error: "Session validation failed" }, 400);
  }
}

// POST /_api/auth/logout  (deletes the stored session, so a copied cookie stops working too)
export async function logout(request: Request, ctx: Ctx): Promise<Response> {
  try {
    const s = await readSessionCookie(request, ctx.env.JWT_SECRET);
    await ctx.fs.delete(`${C.sessions}/${s.id}`);
  } catch {
    // already signed out
  }
  const res = json({ success: true });
  clearSessionCookie(res);
  return res;
}
