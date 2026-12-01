import { accountState } from "../helpers/accountStatus";
import type { User } from "../helpers/User";
import { C } from "./collections";
import type { Ctx } from "./context";
import { NotAuthenticatedError, readSessionCookie, type Session } from "./session";

export type UserDoc = {
  id: number; // the old numeric ID, kept so every link between records stays valid
  email: string;
  emailLower: string;
  displayName: string;
  avatarUrl: string | null;
  role: "admin" | "user";
  accountType: "employer" | "worker";
  suspendedUntil: Date | null;
  suspensionReason: string | null;
  removedAt: Date | null;
};

export type SessionDoc = { userId: number; createdAt: Date; lastAccessed: Date; expiresAt: Date };

// Only touch the stored "last used" time every 5 minutes: each write costs money and a sign-in check happens on every request.
const TOUCH_EVERY_MS = 5 * 60 * 1000;

export async function getServerUserSession(request: Request, ctx: Ctx): Promise<{ user: User & { accountType: UserDoc["accountType"] }; session: Session }> {
  const cookie = await readSessionCookie(request, ctx.env.JWT_SECRET);
  const sessionDoc = await ctx.fs.get<SessionDoc>(`${C.sessions}/${cookie.id}`);
  if (!sessionDoc) throw new NotAuthenticatedError();
  const now = new Date();
  if (sessionDoc.data.expiresAt.getTime() <= now.getTime()) {
    await ctx.fs.delete(sessionDoc.path);
    throw new NotAuthenticatedError();
  }
  const userDoc = await ctx.fs.get<UserDoc>(`${C.users}/${sessionDoc.data.userId}`);
  if (!userDoc) throw new NotAuthenticatedError();
  const u = userDoc.data;

  // A suspended or removed account is signed out everywhere, immediately.
  if (accountState({ suspendedUntil: u.suspendedUntil, removedAt: u.removedAt }, now) !== "active") {
    const all = await ctx.fs.query(C.sessions, { where: [["userId", "==", u.id]], limit: 400 });
    if (all.length) await ctx.fs.commit(all.map((d) => ({ type: "delete" as const, path: d.path })));
    throw new NotAuthenticatedError();
  }

  let lastAccessed = sessionDoc.data.lastAccessed;
  if (now.getTime() - lastAccessed.getTime() > TOUCH_EVERY_MS) {
    lastAccessed = now;
    await ctx.fs.update(sessionDoc.path, { lastAccessed: now });
  }
  return {
    user: { id: u.id, email: u.email, displayName: u.displayName, avatarUrl: u.avatarUrl ?? null, role: u.role, accountType: u.accountType },
    session: { id: cookie.id, createdAt: sessionDoc.data.createdAt.getTime(), lastAccessed: lastAccessed.getTime() },
  };
}
