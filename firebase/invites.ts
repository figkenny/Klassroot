// Item invitations (class, course, quiz) and the commissions they earn.
import { INVITE_DEFAULT_BPS, INVITE_WINDOW_DAYS, clampBps, commissionKobo, pickTouch, type InviteKind } from "../helpers/inviteRules";
import { parseReferralCode } from "../helpers/referralCode";
import { publisherName } from "../helpers/publicName";
import type { UserDoc } from "./auth";
import { C } from "./collections";
import type { Ctx } from "./context";
import { applyLedger } from "./money";
import { notify } from "./notify";
import { formatNaira } from "../helpers/formatNaira";

export const SETTING_INVITE_BPS = "invite_commission_bps";
export async function getInviteBps(ctx: Ctx): Promise<number> {
  const row = await ctx.fs.get<{ value: string }>(`${C.appSettings}/${SETTING_INVITE_BPS}`);
  if (!row) return INVITE_DEFAULT_BPS;
  const n = parseInt(row.data.value, 10);
  return Number.isFinite(n) ? clampBps(n) : INVITE_DEFAULT_BPS;
}

export type InviteItem = { kind: InviteKind; id: number; title: string; priceKobo: number; creatorId: number; creatorName: string; open: boolean };

// What can be invited to: a published class, a published course, or a quiz competition that is still taking entries.
export async function loadInviteItem(ctx: Ctx, kind: InviteKind, id: number): Promise<InviteItem | null> {
  const name = async (uid: number) => {
    const u = (await ctx.fs.get<UserDoc>(`${C.users}/${uid}`))?.data;
    return u ? publisherName(u.role, u.displayName) : "Klassroot";
  };
  if (kind === "class") {
    const c = (await ctx.fs.get<{ id: number; title: string; priceKobo: number; tutorId: number; status: string; enrollUntil: Date | null }>(`${C.classrooms}/${id}`))?.data;
    if (!c) return null;
    return { kind, id: c.id, title: c.title, priceKobo: c.priceKobo, creatorId: c.tutorId, creatorName: await name(c.tutorId), open: c.status === "published" && (!c.enrollUntil || c.enrollUntil.getTime() > Date.now()) };
  }
  if (kind === "course") {
    const c = (await ctx.fs.get<{ id: number; title: string; priceKobo: number; creatorId: number; status: string }>(`${C.courses}/${id}`))?.data;
    if (!c) return null;
    return { kind, id: c.id, title: c.title, priceKobo: c.priceKobo, creatorId: c.creatorId, creatorName: await name(c.creatorId), open: c.status === "published" };
  }
  const q = (await ctx.fs.get<{ id: number; title: string; entryFeeKobo: number; createdBy: number; stage: string }>(`${C.quizCompetitions}/${id}`))?.data;
  if (!q) return null;
  return { kind, id: q.id, title: q.title, priceKobo: q.entryFeeKobo, creatorId: q.createdBy, creatorName: await name(q.createdBy), open: q.stage === "registration" };
}

const enrollmentPath = (kind: InviteKind, targetId: number, userId: number) =>
  `${kind === "class" ? C.classEnrollments : kind === "course" ? C.courseEnrollments : C.quizEntries}/${targetId}_${userId}`;

// The invitee opened an invitation (they must be signed in). Remember it so a later payment can be matched to it.
export async function recordTouch(ctx: Ctx, inviteeId: number, input: { code: string; kind: InviteKind; targetId: number }) {
  const inviterId = parseReferralCode(input.code);
  if (!inviterId) return { recorded: false as const, reason: "That invite link isn't valid." };
  if (inviterId === inviteeId) return { recorded: false as const, reason: "This is your own invite link." };
  if ((await getInviteBps(ctx)) <= 0) return { recorded: false as const, reason: "Invite commissions are switched off." };
  if (!(await ctx.fs.get(`${C.users}/${inviterId}`))) return { recorded: false as const, reason: "That invite link isn't valid." };
  const item = await loadInviteItem(ctx, input.kind, input.targetId);
  if (!item || !item.open) return { recorded: false as const, reason: "This is no longer open for new members." };
  if (item.creatorId === inviterId) return { recorded: false as const, reason: "The person who runs this can't earn invite commissions on it." };
  if (await ctx.fs.get(enrollmentPath(input.kind, input.targetId, inviteeId))) return { recorded: false as const, reason: "You have already joined this." };
  const since = new Date(Date.now() - 10 * 60_000);
  const mine = await ctx.fs.query<{ inviterId: number; kind: string; targetId: number }>(C.inviteTouches, { where: [["inviteeId", "==", inviteeId], ["createdAt", ">", since]], limit: 100 });
  if (!mine.some((t) => t.data.inviterId === inviterId && t.data.kind === input.kind && t.data.targetId === input.targetId)) {
    await ctx.fs.set(`${C.inviteTouches}/${crypto.randomUUID().replace(/-/g, "")}`, { inviteeId, inviterId, kind: input.kind, targetId: input.targetId, createdAt: new Date() });
  }
  return { recorded: true as const, title: item.title };
}

type Touch = { inviterId: number; kind: InviteKind; targetId: number; createdAt: Date };
type EnrollRef = { id: number; priceKobo?: number; paidKobo?: number; createdAt: Date };

// Pays commissions for every paid enrollment of this invitee that followed an invitation. Safe to call as often as you like:
// each enrollment can only ever earn one commission (the commission document ID is fixed).
export async function settleCommissions(ctx: Ctx, inviteeId: number) {
  const bps = await getInviteBps(ctx);
  if (bps <= 0) return [];
  const since = new Date(Date.now() - (INVITE_WINDOW_DAYS + 1) * 24 * 3600_000);
  const touches = (await ctx.fs.query<Touch>(C.inviteTouches, { where: [["inviteeId", "==", inviteeId], ["createdAt", ">", since]], limit: 300 })).map((t) => t.data);
  if (!touches.length) return [];
  const invitee = (await ctx.fs.get<UserDoc>(`${C.users}/${inviteeId}`))?.data;
  if (!invitee) return [];
  const groups = new Map<string, Touch[]>();
  for (const t of touches) groups.set(`${t.kind}:${t.targetId}`, [...(groups.get(`${t.kind}:${t.targetId}`) ?? []), t]);
  const paid: { inviterId: number; inviteeName: string; title: string; commissionKobo: number }[] = [];
  for (const group of groups.values()) {
    const { kind, targetId } = group[0];
    const item = await loadInviteItem(ctx, kind, targetId);
    if (!item) continue;
    if (kind === "quiz" && (await ctx.fs.get<{ stage: string }>(`${C.quizCompetitions}/${targetId}`))?.data.stage === "cancelled") continue;
    const e = (await ctx.fs.get<EnrollRef>(enrollmentPath(kind, targetId, inviteeId)))?.data;
    const paidKobo = e ? (kind === "quiz" ? e.paidKobo : e.priceKobo) ?? 0 : 0;
    if (!e || paidKobo <= 0) continue;
    const touch = pickTouch(group, e.createdAt);
    if (!touch || touch.inviterId === inviteeId || touch.inviterId === item.creatorId) continue; // nobody earns on their own purchase or on something they run
    const amount = commissionKobo(paidKobo, bps);
    if (amount <= 0) continue;
    const path = `${C.inviteCommissions}/${kind}_${e.id}`;
    const done = await ctx.fs.transaction(async (tx) => {
      if (await tx.get(path)) return false;
      tx.write({ type: "set", path, mustNotExist: true, data: { inviterId: touch.inviterId, inviteeId, kind, targetId, enrollmentRef: e.id, title: item.title, paidKobo, bps, commissionKobo: amount, status: "paid", reversedAt: null, createdAt: new Date() } });
      await applyLedger(tx, [{ userId: touch.inviterId, kind: "referral_reward", amountKobo: amount, note: `Invite commission: ${invitee.displayName} joined ${item.title}`.slice(0, 120) }]);
      return true;
    });
    if (done) paid.push({ inviterId: touch.inviterId, inviteeName: invitee.displayName, title: item.title, commissionKobo: amount });
  }
  return paid;
}

type Commission = { inviterId: number; inviteeId: number; kind: InviteKind; targetId: number; enrollmentRef: number; title: string; paidKobo: number; bps: number; commissionKobo: number; status: string; createdAt: Date };

// If an invitee's payment was refunded (their enrollment no longer exists, or the competition was cancelled), the commission is
// taken back from the inviter. Returns how many were reversed.
export async function reverseStaleCommissions(ctx: Ctx, scope: { inviterId?: number; inviteeId?: number }): Promise<number> {
  const where: [string, "==", unknown][] = [["status", "==", "paid"]];
  if (scope.inviterId) where.push(["inviterId", "==", scope.inviterId]);
  if (scope.inviteeId) where.push(["inviteeId", "==", scope.inviteeId]);
  const rows = await ctx.fs.query<Commission>(C.inviteCommissions, { where, limit: 200 });
  let n = 0;
  for (const row of rows) {
    const c = row.data;
    const e = (await ctx.fs.get<EnrollRef>(enrollmentPath(c.kind, c.targetId, c.inviteeId)))?.data;
    const gone = !e || e.id !== c.enrollmentRef || (c.kind === "quiz" && (await ctx.fs.get<{ stage: string }>(`${C.quizCompetitions}/${c.targetId}`))?.data.stage === "cancelled");
    if (!gone) continue;
    const reversed = await ctx.fs.transaction(async (tx) => {
      const cur = await tx.get<Commission>(row.path);
      if (!cur || cur.data.status !== "paid") return false;
      tx.write({ type: "update", path: row.path, data: { status: "reversed", reversedAt: new Date() } });
      await applyLedger(tx, [{ userId: c.inviterId, kind: "refund_clawback", amountKobo: -c.commissionKobo, note: `Invite commission taken back (refund): ${c.title}`.slice(0, 120) }], { allowNegative: true });
      return true;
    });
    if (reversed) n += 1;
  }
  return n;
}

export async function myInviteEarnings(ctx: Ctx, inviterId: number) {
  await reverseStaleCommissions(ctx, { inviterId });
  const rows = (await ctx.fs.query<Commission>(C.inviteCommissions, { where: [["inviterId", "==", inviterId]], orderBy: [["createdAt", "desc"]], limit: 100 })).map((r, i) => ({ ...r.data, id: i + 1 }));
  const names = new Map<number, string>();
  for (const r of rows) if (!names.has(r.inviteeId)) names.set(r.inviteeId, (await ctx.fs.get<UserDoc>(`${C.users}/${r.inviteeId}`))?.data.displayName ?? "Member");
  const paid = rows.filter((r) => r.status === "paid");
  return {
    bps: await getInviteBps(ctx),
    totalKobo: paid.reduce((s, r) => s + r.commissionKobo, 0),
    count: paid.length,
    items: rows.map((r) => ({ id: r.id, kind: r.kind, title: r.title, inviteeName: names.get(r.inviteeId)!, paidKobo: r.paidKobo, percent: r.bps / 100, commissionKobo: r.commissionKobo, status: r.status as "paid" | "reversed", createdAt: r.createdAt.toISOString() })),
  };
}

export async function settleAndNotify(ctx: Ctx, inviteeId: number) {
  await reverseStaleCommissions(ctx, { inviteeId });
  const paid = await settleCommissions(ctx, inviteeId);
  for (const p of paid) {
    await notify(ctx, p.inviterId, { type: "invite", title: "You earned an invite commission", body: `${p.inviteeName} joined "${p.title}" with your invite. You earned ${formatNaira(p.commissionKobo)}.`, link: "/dashboard" });
  }
  return { paid: paid.length };
}
