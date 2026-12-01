// Account group: sign-up check, register, forgot/reset password, "me", wallet deposits list, transfer lookup + history.
import superjson from "superjson";
import { z } from "zod";
import { HttpError } from "../../helpers/HttpError";
import { EMAIL_FROM, MAX_RESETS_PER_HOUR, RESET_TTL_MS, passwordChangedEmail, resetEmail, safeOrigin } from "../../helpers/passwordReset";
import { INVITE_DEFAULT_BPS, clampBps } from "../../helpers/inviteRules";
import { parseReferralCode } from "../../helpers/referralCode";
import { tutorBadge } from "../../helpers/tutorRules";
import { cleanEmail, maskedName } from "../../helpers/transferRules";
import { accountState } from "../../helpers/accountStatus";
import { schema as registerSchema } from "../../endpoints/auth/register_with_password_POST.schema";
import { schema as forgotSchema } from "../../endpoints/auth/forgot_password_POST.schema";
import { schema as resetSchema } from "../../endpoints/auth/reset_password_POST.schema";
import { schema as lookupSchema } from "../../endpoints/transfer/lookup_GET.schema";
import { getServerUserSession, type SessionDoc, type UserDoc } from "../auth";
import { C, id as docId } from "../collections";
import type { Ctx } from "../context";
import { nextNumericId } from "../counters";
import { randomHex, sha256Hex } from "../crypto";
import { sendEmail } from "../email";
import { hashPassword } from "../passwords";
import { readWallet, walletView } from "../money";
import { notificationWrite } from "../notify";
import { runEndpoint } from "../runEndpoint";
import { SessionExpirationSeconds, randomSessionId, writeSessionCookie } from "../session";
import { checkSignupAnswer, newSignupCheck } from "../signupCheck";
import type { DepositDoc } from "../deposits";

const json = (data: unknown, status = 200, headers: Record<string, string> = {}) => new Response(superjson.stringify(data), { status, headers: { "Content-Type": "application/json", ...headers } });

// GET /_api/auth/signup_check
export async function signupCheck(_request: Request, ctx: Ctx): Promise<Response> {
  return json(await newSignupCheck(ctx.env.JWT_SECRET), 200, { "Cache-Control": "no-store" });
}

// POST /_api/auth/register_with_password
export async function register(request: Request, ctx: Ctx): Promise<Response> {
  try {
    const { email: rawEmail, password, displayName, accountType, referralCode, checkToken, checkAnswer } = registerSchema.parse(superjson.parse(await request.text()));
    const check = await checkSignupAnswer(ctx.env.JWT_SECRET, checkToken, checkAnswer);
    if (check !== "ok") {
      const message =
        check === "missing" ? "Please answer the security question (for example 2 + 5). If you don't see it, refresh the page or update the app."
        : check === "expired" ? "The security question expired. Please answer the new one."
        : "That answer is wrong. Please try the new question.";
      return json({ message }, 400);
    }
    const email = rawEmail.trim().toLowerCase();
    const taken = () => json({ message: "email already in use" }, 409);
    if ((await ctx.fs.query(C.users, { where: [["emailLower", "==", email]], limit: 1 })).length) return taken();

    const passwordHash = await hashPassword(ctx, email, password);
    const now = new Date();
    const referrerId = referralCode ? parseReferralCode(referralCode) : null;
    let userId = 0;
    try {
      await ctx.fs.transaction(async (tx) => {
        userId = await nextNumericId(tx, "users");
        const referrer = referrerId && referrerId !== userId ? await tx.get(`${C.users}/${referrerId}`) : null;
        // the email key is what makes "one account per address" true: a second sign-up can't create the same document
        tx.write({ type: "set", path: `${C.emailKeys}/${docId.emailKey(email)}`, mustNotExist: true, data: { userId } });
        tx.write({ type: "set", path: `${C.users}/${userId}`, mustNotExist: true, data: { id: userId, email, emailLower: email, displayName, avatarUrl: null, role: "user", accountType, suspendedUntil: null, suspensionReason: null, removedAt: null, createdAt: now } });
        tx.write({ type: "set", path: `${C.userSecrets}/${userId}`, data: { passwordHash } });
        // invalid or unknown invite codes are ignored; they never block sign-up
        if (referrer && referrerId) tx.write({ type: "set", path: `${C.referrals}/${userId}`, data: { referrerId, referredId: userId, status: "pending", rewardKobo: 0, rewardedAt: null, createdAt: now } });
      });
    } catch (e) {
      if (e instanceof Error && /already exists|ALREADY_EXISTS/i.test(e.message)) return taken();
      throw e;
    }

    const sessionId = randomSessionId();
    const session: SessionDoc = { userId, createdAt: now, lastAccessed: now, expiresAt: new Date(now.getTime() + SessionExpirationSeconds * 1000) };
    await ctx.fs.set(`${C.sessions}/${sessionId}`, session, { mustNotExist: true });
    const res = json({ user: { id: userId, email, displayName, createdAt: now, role: "user" as const } });
    await writeSessionCookie(res, { id: sessionId, createdAt: now.getTime(), lastAccessed: now.getTime() }, ctx.env.JWT_SECRET);
    return res;
  } catch (e) {
    console.error("Registration error:", e);
    return json({ message: e instanceof z.ZodError ? e.errors.map((x) => x.message).join(", ") : "Registration failed" }, 400);
  }
}

type ResetDoc = { userId: number; createdAt: Date; expiresAt: Date; usedAt: Date | null };
const FORGOT_MESSAGE = "If an account exists for that email, we've sent a link to reset the password. It works for 1 hour. Check your spam folder too.";

// POST /_api/auth/forgot_password  (answers the same way whether or not the email has an account)
export async function forgotPassword(request: Request, ctx: Ctx): Promise<Response> {
  let email: string;
  try {
    email = forgotSchema.parse(superjson.parse(await request.text())).email.toLowerCase();
  } catch {
    return json({ message: "Enter the email you registered with." }, 400);
  }
  try {
    const found = (await ctx.fs.query<UserDoc>(C.users, { where: [["emailLower", "==", email]], limit: 1 }))[0]?.data;
    if (found) {
      const recent = await ctx.fs.aggregate(C.passwordResets, { where: [["userId", "==", found.id], ["createdAt", ">", new Date(Date.now() - 3600_000)]] }, [{ alias: "n", count: true }]);
      if (recent.n < MAX_RESETS_PER_HOUR) {
        const token = randomHex(32);
        const now = new Date();
        await ctx.fs.transaction(async (tx) => {
          // only the newest link works
          for (const old of await tx.query<ResetDoc>(C.passwordResets, { where: [["userId", "==", found.id], ["usedAt", "==", null]], limit: 50 })) tx.write({ type: "update", path: old.path, data: { usedAt: now } });
          tx.write({ type: "set", path: `${C.passwordResets}/${await sha256Hex(token)}`, mustNotExist: true, data: { userId: found.id, createdAt: now, expiresAt: new Date(now.getTime() + RESET_TTL_MS), usedAt: null } });
        });
        const mail = resetEmail(found.displayName, `${safeOrigin(request)}/reset-password?token=${token}`);
        const sent = await sendEmail(ctx, { from: EMAIL_FROM, to: found.email, subject: mail.subject, html: mail.html, text: mail.text });
        if (!sent.ok) console.error("password reset email failed:", sent.error);
      }
    }
  } catch (e) {
    console.error("forgot password error", e);
  }
  return json({ ok: true, message: FORGOT_MESSAGE });
}

// POST /_api/auth/reset_password  (the link works once; afterwards every device is signed out and any lock-out is cleared)
export async function resetPassword(request: Request, ctx: Ctx): Promise<Response> {
  const BAD_LINK = "This reset link is invalid or has expired. Please request a new one.";
  let token: string, password: string;
  try {
    ({ token, password } = resetSchema.parse(superjson.parse(await request.text())));
  } catch (e) {
    return json({ message: e instanceof Error && e.message.includes("8 characters") ? "Password must be at least 8 characters." : BAD_LINK }, 400);
  }
  try {
    const path = `${C.passwordResets}/${await sha256Hex(token)}`;
    const now = new Date();
    // check the link first, so a wrong link can never change anyone's password
    const pre = await ctx.fs.get<ResetDoc>(path);
    const preUser = pre && pre.data.usedAt === null && pre.data.expiresAt.getTime() > now.getTime() ? await ctx.fs.get<UserDoc>(`${C.users}/${pre.data.userId}`) : null;
    if (!preUser) return json({ message: BAD_LINK }, 400);
    const passwordHash = await hashPassword(ctx, preUser.data.email.trim().toLowerCase(), password);
    const user = await ctx.fs.transaction(async (tx) => {
      const row = await tx.get<ResetDoc>(path);
      if (!row || row.data.usedAt !== null || row.data.expiresAt.getTime() <= now.getTime()) return null;
      const u = await tx.get<UserDoc>(`${C.users}/${row.data.userId}`);
      if (!u) return null;
      tx.write({ type: "update", path, data: { usedAt: now } });
      for (const other of await tx.query<ResetDoc>(C.passwordResets, { where: [["userId", "==", u.data.id], ["usedAt", "==", null]], limit: 50 })) if (other.path !== path) tx.write({ type: "update", path: other.path, data: { usedAt: now } });
      tx.write({ type: "set", path: `${C.userSecrets}/${u.data.id}`, data: { passwordHash } });
      for (const s of await tx.query(C.sessions, { where: [["userId", "==", u.data.id]], limit: 400 })) tx.write({ type: "delete", path: s.path });
      tx.write({ type: "delete", path: `${C.loginAttempts}/${docId.emailKey(u.data.email)}` });
      tx.write(notificationWrite(u.data.id, { type: "security", title: "Your password was changed", body: "If this wasn't you, reset your password again and contact support.", link: "/login" }));
      return u.data;
    });
    if (!user) return json({ message: BAD_LINK }, 400);
    const mail = passwordChangedEmail(user.displayName);
    const sent = await sendEmail(ctx, { from: EMAIL_FROM, to: user.email, subject: mail.subject, html: mail.html, text: mail.text });
    if (!sent.ok) console.error("password changed email failed:", sent.error);
    return json({ ok: true });
  } catch (e) {
    console.error("reset password error", e);
    if (e instanceof HttpError) return json({ message: e.message }, e.status);
    return json({ message: "Could not change the password. Please try again." }, 500);
  }
}

// GET /_api/me
export const me = (request: Request, ctx: Ctx) =>
  runEndpoint(request, ctx, { rule: "any" }, async (actor) => {
    const [u, app, agent, fin, bps, wallet] = await Promise.all([
      ctx.fs.get<UserDoc>(`${C.users}/${actor.id}`),
      ctx.fs.get<Parameters<typeof tutorBadge>[0]>(`${C.tutorApplications}/${actor.id}`),
      ctx.fs.get(`${C.supportAgents}/${actor.id}`),
      ctx.fs.query<{ role: string }>(C.financeTeam, { where: [["userId", "==", actor.id]], limit: 1 }),
      ctx.fs.get<{ value: string }>(`${C.appSettings}/invite_commission_bps`),
      readWallet(ctx.fs, actor.id),
    ]);
    const n = parseInt(bps?.data.value ?? "", 10);
    const v = walletView(wallet);
    return {
      ...actor,
      tutorBadge: tutorBadge(app?.data ?? null),
      avatarUrl: u?.data.avatarUrl ?? null,
      balanceKobo: v.balanceKobo,
      withdrawableKobo: v.withdrawableKobo,
      isSupportAgent: !!agent,
      financeRole: fin[0] ? (fin[0].data.role === "head" ? ("head" as const) : ("member" as const)) : null,
      invitePercent: (bps && Number.isFinite(n) ? clampBps(n) : INVITE_DEFAULT_BPS) / 100,
    };
  });

// GET /_api/wallet/deposits
export const walletDeposits = (request: Request, ctx: Ctx) =>
  runEndpoint(request, ctx, { rule: "any" }, async (actor) => {
    const [rows, wallet] = await Promise.all([
      ctx.fs.query<DepositDoc>(C.deposits, { where: [["userId", "==", actor.id]], orderBy: [["createdAt", "desc"]], limit: 10 }),
      readWallet(ctx.fs, actor.id),
    ]);
    const v = walletView(wallet);
    return {
      items: rows.map((d) => ({ id: d.data.id ?? 0, amountKobo: d.data.amountKobo, status: d.data.status, reference: d.data.reference, createdAt: d.data.createdAt.toISOString() })),
      withdrawableKobo: v.withdrawableKobo,
      lockedKobo: v.lockedKobo,
    };
  });

// GET /_api/transfer/lookup  (only a shortened name is shown; lookups are limited so the form can't reveal who is registered)
export const transferLookup = (request: Request, ctx: Ctx) =>
  runEndpoint(request, ctx, { rule: "any", schema: lookupSchema }, async (actor, input) => {
    const recent = await ctx.fs.aggregate(C.transferLookups, { where: [["userId", "==", actor.id], ["createdAt", ">", new Date(Date.now() - 3600_000)]] }, [{ alias: "n", count: true }]);
    if (recent.n >= 30) throw new HttpError(429, "Too many lookups. Please try again in a while.");
    await ctx.fs.set(`${C.transferLookups}/${randomHex(12)}`, { userId: actor.id, createdAt: new Date() });
    const u = (await ctx.fs.query<UserDoc>(C.users, { where: [["emailLower", "==", cleanEmail(input.email)]], limit: 1 }))[0]?.data;
    if (!u || u.role === "admin" || accountState({ suspendedUntil: u.suspendedUntil, removedAt: u.removedAt }) !== "active") throw new HttpError(404, "We couldn't find an active member with that email.");
    if (u.id === actor.id) throw new HttpError(400, "That's your own email. Enter your friend's email.");
    return { name: maskedName(u.displayName) };
  });

// GET /_api/transfer/history
export const transferHistory = (request: Request, ctx: Ctx) =>
  runEndpoint(request, ctx, { rule: "any" }, async (actor) => {
    type T = { id: number; senderId: number; recipientId: number; amountKobo: number; note: string; createdAt: Date };
    const [sent, got] = await Promise.all(
      (["senderId", "recipientId"] as const).map((f) => ctx.fs.query<T>(C.walletTransfers, { where: [[f, "==", actor.id]], orderBy: [["createdAt", "desc"]], limit: 30 }))
    );
    const rows = [...sent, ...got].map((d) => d.data).sort((a, b) => b.createdAt.getTime() - a.createdAt.getTime()).slice(0, 30);
    const names = new Map<number, string>();
    for (const t of rows) {
      const other = t.senderId === actor.id ? t.recipientId : t.senderId;
      if (!names.has(other)) names.set(other, (await ctx.fs.get<UserDoc>(`${C.users}/${other}`))?.data.displayName ?? "Member");
    }
    return {
      items: rows.map((t) => {
        const wasSent = t.senderId === actor.id;
        return { id: t.id, direction: wasSent ? ("sent" as const) : ("received" as const), amountKobo: t.amountKobo, otherName: maskedName(names.get(wasSent ? t.recipientId : t.senderId)!), note: t.note, createdAt: t.createdAt.toISOString() };
      }),
    };
  });
