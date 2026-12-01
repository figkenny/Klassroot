// Invite links: a person invited by an admin (bulk import) opens the link, sees their name, and sets a password.
import superjson from "superjson";
import { HttpError } from "../../helpers/HttpError";
import { schema as claimSchema } from "../../endpoints/claim_POST.schema";
import { schema as setupSchema } from "../../endpoints/setup_POST.schema";
import { C, id as docId } from "../collections";
import type { Ctx } from "../context";
import { hashPassword } from "../passwords";
import { nextNumericId } from "../counters";
import { timingSafeEqual } from "../crypto";
import { runEndpoint } from "../runEndpoint";
import { SessionExpirationSeconds, randomSessionId, writeSessionCookie } from "../session";
import type { SessionDoc } from "../auth";

type InviteDoc = { id: number; email: string; displayName: string; token: string; claimedUserId: number | null };
const json = (data: unknown, status = 200) => new Response(superjson.stringify(data), { status, headers: { "Content-Type": "application/json" } });
const open = async (ctx: Ctx, token: string) => (token ? (await ctx.fs.query<InviteDoc>(C.invites, { where: [["token", "==", token]], limit: 1 }))[0] : undefined);

// GET /_api/claim?token=...
export async function claimGet(request: Request, ctx: Ctx): Promise<Response> {
  const inv = await open(ctx, new URL(request.url).searchParams.get("token") ?? "");
  if (!inv || inv.data.claimedUserId !== null) return json({ error: "This invite link is invalid or already used" }, 404);
  return json({ displayName: inv.data.displayName, email: inv.data.email });
}

// POST /_api/claim
export async function claimPost(request: Request, ctx: Ctx): Promise<Response> {
  try {
    const input = claimSchema.parse(superjson.parse(await request.text()));
    const found = await open(ctx, input.token);
    if (!found || found.data.claimedUserId !== null) throw new HttpError(404, "This invite link is invalid or already used");
    const passwordHash = await hashPassword(ctx, found.data.email.trim().toLowerCase(), input.password);
    const now = new Date();
    let userId = 0;
    let invite = found.data;
    try {
      await ctx.fs.transaction(async (tx) => {
        const cur = await tx.get<InviteDoc>(found.path);
        if (!cur || cur.data.claimedUserId !== null) throw new HttpError(404, "This invite link is invalid or already used");
        invite = cur.data;
        const email = invite.email.trim().toLowerCase();
        if ((await tx.query(C.users, { where: [["emailLower", "==", email]], limit: 1 })).length) throw new HttpError(409, "An account with this email already exists. Please log in.");
        userId = await nextNumericId(tx, "users");
        // one account per address, as in normal sign-up
        tx.write({ type: "set", path: `${C.emailKeys}/${docId.emailKey(email)}`, mustNotExist: true, data: { userId } });
        tx.write({ type: "set", path: `${C.users}/${userId}`, mustNotExist: true, data: { id: userId, email, emailLower: email, displayName: invite.displayName, avatarUrl: null, role: "user", accountType: "worker", suspendedUntil: null, suspensionReason: null, removedAt: null, createdAt: now } });
        tx.write({ type: "set", path: `${C.userSecrets}/${userId}`, data: { passwordHash } });
        tx.write({ type: "update", path: found.path, data: { claimedUserId: userId, claimedAt: now } });
      });
    } catch (e) {
      if (e instanceof Error && /already exists|ALREADY_EXISTS/i.test(e.message)) throw new HttpError(409, "An account with this email already exists. Please log in.");
      throw e;
    }
    const sessionId = randomSessionId();
    const session: SessionDoc = { userId, createdAt: now, lastAccessed: now, expiresAt: new Date(now.getTime() + SessionExpirationSeconds * 1000) };
    await ctx.fs.set(`${C.sessions}/${sessionId}`, session, { mustNotExist: true });
    const res = json({ user: { id: userId, email: invite.email.trim().toLowerCase(), displayName: invite.displayName, avatarUrl: null, role: "user" as const } });
    await writeSessionCookie(res, { id: sessionId, createdAt: now.getTime(), lastAccessed: now.getTime() }, ctx.env.JWT_SECRET);
    return res;
  } catch (e) {
    return json({ error: e instanceof Error ? e.message : "Could not claim invite" }, e instanceof HttpError ? e.status : 400);
  }
}

// One-time owner setup: the first logged-in person who knows ADMIN_SETUP_KEY becomes admin. Once any admin exists it refuses everyone.
export const setupPost = (r: Request, ctx: Ctx) => runEndpoint(r, ctx, { rule: "any", schema: setupSchema }, async (actor, input) => {
  const expected = ctx.env.ADMIN_SETUP_KEY;
  if (!expected) throw new HttpError(500, "ADMIN_SETUP_KEY is not set");
  if (!timingSafeEqual(input.setupKey, expected)) throw new HttpError(403, "Incorrect setup key");
  await ctx.fs.transaction(async (tx) => {
    if ((await tx.query(C.users, { where: [["role", "==", "admin"]], limit: 1 })).length) throw new HttpError(409, "An admin already exists");
    tx.write({ type: "update", path: `${C.users}/${actor.id}`, data: { role: "admin" } });
  });
  return { ok: true as const };
});
