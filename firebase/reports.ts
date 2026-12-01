// What a member has earned and spent, and who they invited.
import { INCOME_KINDS, type IncomeKind } from "../helpers/incomeRules";
import { SPEND_KEY_OF, SPEND_KINDS, MOVED_KEYS, MOVED_KINDS, OFFSET_KINDS, type SpendKey } from "../helpers/spendRules";
import { makeReferralCode } from "../helpers/referralCode";
import { parseRecruitBps, SETTING_TUTOR_RECRUIT_BPS } from "../helpers/tutorRecruitRules";
import { tutorStage } from "../helpers/tutorRules";
import { getAliases, getUsers, lagosStarts, shownAvatar, shownName } from "./aliases";
import { C } from "./collections";
import type { Ctx } from "./context";

type Totals = { totalKobo: number; monthKobo: number; todayKobo: number };
// total / this month / today for each kind, summed by Firestore (no documents downloaded)
async function totalsByKind(ctx: Ctx, userId: number, kinds: readonly string[]): Promise<Map<string, Totals>> {
  const { today, month } = lagosStarts();
  const base = (kind: string) => [["userId", "==", userId], ["kind", "==", kind]] as [string, "==" | ">=", unknown][];
  const out = new Map<string, Totals>();
  await Promise.all(kinds.map(async (k) => {
    const sum = async (from?: Date) => (await ctx.fs.aggregate(C.ledger, { where: from ? [...base(k), ["createdAt", ">=", from]] : base(k) }, [{ alias: "s", sumField: "amountKobo" }])).s;
    const [totalKobo, monthKobo, todayKobo] = await Promise.all([sum(), sum(month), sum(today)]);
    if (totalKobo !== 0) out.set(k, { totalKobo, monthKobo, todayKobo });
  }));
  return out;
}
type LedgerRow = { kind: string; amountKobo: number; note: string | null; createdAt: Date };
const recentLedger = async (ctx: Ctx, userId: number, kinds: string[]) => {
  const rows: { id: string; data: LedgerRow }[] = [];
  for (let i = 0; i < kinds.length; i += 30) rows.push(...(await ctx.fs.query<LedgerRow>(C.ledger, { where: [["userId", "==", userId], ["kind", "in", kinds.slice(i, i + 30)]], orderBy: [["createdAt", "desc"]], limit: 30 })));
  return rows.sort((a, b) => b.data.createdAt.getTime() - a.data.createdAt.getTime()).slice(0, 30);
};

export async function incomeSummary(ctx: Ctx, userId: number) {
  const byKind = await totalsByKind(ctx, userId, INCOME_KINDS);
  const sources = [...byKind.entries()].map(([kind, t]) => ({ kind: kind as IncomeKind, ...t })).sort((a, b) => b.totalKobo - a.totalKobo);
  const recent = await recentLedger(ctx, userId, [...INCOME_KINDS]);
  return {
    todayKobo: sources.reduce((a, s) => a + s.todayKobo, 0),
    monthKobo: sources.reduce((a, s) => a + s.monthKobo, 0),
    allKobo: sources.reduce((a, s) => a + s.totalKobo, 0),
    sources,
    recent: recent.map((e, i) => ({ id: i + 1, kind: e.data.kind as IncomeKind, amountKobo: e.data.amountKobo, note: e.data.note, createdAt: e.data.createdAt.toISOString() })),
  };
}

export async function spendingSummary(ctx: Ctx, userId: number) {
  const byKind = await totalsByKind(ctx, userId, [...SPEND_KINDS, ...MOVED_KINDS, ...OFFSET_KINDS]);
  const byKey = new Map<SpendKey, Totals>();
  for (const [kind, t] of byKind) {
    const key = SPEND_KEY_OF[kind];
    if (!key) continue;
    const cur = byKey.get(key) ?? { totalKobo: 0, monthKobo: 0, todayKobo: 0 };
    // spending is stored as negative amounts; refunds are positive and cancel part of it
    cur.totalKobo -= t.totalKobo; cur.monthKobo -= t.monthKobo; cur.todayKobo -= t.todayKobo;
    byKey.set(key, cur);
  }
  const sources = [...byKey.entries()].map(([key, v]) => ({ key, ...v })).filter((s) => s.totalKobo > 0).sort((a, b) => b.totalKobo - a.totalKobo);
  const spent = sources.filter((s) => !MOVED_KEYS.includes(s.key));
  const recent = await recentLedger(ctx, userId, [...SPEND_KINDS, ...MOVED_KINDS]);
  return {
    todayKobo: spent.reduce((a, s) => a + s.todayKobo, 0),
    monthKobo: spent.reduce((a, s) => a + s.monthKobo, 0),
    allKobo: spent.reduce((a, s) => a + s.totalKobo, 0),
    sources,
    recent: recent.map((e, i) => ({ id: i + 1, key: SPEND_KEY_OF[e.data.kind], amountKobo: Math.abs(e.data.amountKobo), note: e.data.note, createdAt: e.data.createdAt.toISOString() })),
  };
}

type RefDoc = { referrerId: number; referredId: number; status: string; rewardKobo: number; createdAt: Date };
const invitedBy = (ctx: Ctx, userId: number) => ctx.fs.query<RefDoc>(C.referrals, { where: [["referrerId", "==", userId]], orderBy: [["createdAt", "desc"]], limit: 300 });

export async function myReferrals(ctx: Ctx, userId: number) {
  const [setting, rows] = await Promise.all([ctx.fs.get<{ value: string }>(`${C.appSettings}/referral_reward_kobo`), invitedBy(ctx, userId)]);
  const users = await getUsers(ctx, rows.map((r) => r.data.referredId));
  const items = rows.slice(0, 100).map(({ data: r }) => ({ name: users.get(r.referredId)?.displayName ?? "Member", status: r.status === "rewarded" ? ("rewarded" as const) : ("pending" as const), rewardKobo: r.rewardKobo, createdAt: r.createdAt.toISOString() }));
  return { code: makeReferralCode(userId), rewardKobo: Math.max(0, parseInt(setting?.data.value ?? "0", 10) || 0), items, totalEarnedKobo: rows.reduce((s, r) => s + (r.data.status === "rewarded" ? r.data.rewardKobo : 0), 0) };
}

type AppDoc = { status: string; grandfathered?: boolean; trainingPassedAt?: Date | null; feePaidAt?: Date | null };
export async function referralNetwork(ctx: Ctx, actor: { id: number; role: string }) {
  const [rows, inviterRef] = await Promise.all([invitedBy(ctx, actor.id), ctx.fs.get<RefDoc>(`${C.referrals}/${actor.id}`)]);
  const ids = [...rows.map((r) => r.data.referredId), ...(inviterRef ? [inviterRef.data.referrerId] : [])];
  const [users, aliases] = await Promise.all([getUsers(ctx, ids), getAliases(ctx, ids)]);
  const apps = new Map<number, AppDoc>();
  await Promise.all(ids.map(async (id) => { const a = await ctx.fs.get<AppDoc>(`${C.tutorApplications}/${id}`); if (a) apps.set(id, a.data); }));
  const roleOf = (id: number) => {
    const u = users.get(id);
    if (u?.role === "admin") return "klassroot" as const;
    const a = apps.get(id);
    const stage = tutorStage(a ? { status: a.status, grandfathered: a.grandfathered ?? false, trainingPassedAt: a.trainingPassedAt ?? null, feePaidAt: a.feePaidAt ?? null } : null);
    return stage === "active" ? ("tutor" as const) : stage === "training" || stage === "fee" ? ("tutor_training" as const) : stage === "pending" ? ("applicant" as const) : ("member" as const);
  };
  const shape = (id: number, at: Date) => {
    const u = users.get(id);
    const who = { id, role: u?.role ?? "user", displayName: u?.displayName ?? "Member", avatarUrl: u?.avatarUrl ?? null };
    return { name: shownName(aliases, who, actor.role), role: roleOf(id), avatarUrl: shownAvatar(aliases, who, actor.role), joinedAt: at.toISOString() };
  };
  const items = rows.map((r) => shape(r.data.referredId, r.data.createdAt));
  return {
    invitedBy: inviterRef ? shape(inviterRef.data.referrerId, inviterRef.data.createdAt) : null,
    invitees: items,
    counts: { total: items.length, tutors: items.filter((i) => i.role === "tutor" || i.role === "tutor_training").length, members: items.filter((i) => i.role === "member" || i.role === "applicant").length },
  };
}

export async function tutorRecruits(ctx: Ctx, userId: number) {
  const [rows, setting] = await Promise.all([ctx.fs.query<RefDoc>(C.referrals, { where: [["referrerId", "==", userId]], orderBy: [["createdAt", "desc"]], limit: 200 }), ctx.fs.get<{ value: string }>(`${C.appSettings}/${SETTING_TUTOR_RECRUIT_BPS}`)]);
  const ids = rows.map((r) => r.data.referredId);
  const users = await getUsers(ctx, ids);
  const items = await Promise.all(rows.map(async ({ data: r }) => {
    const app = await ctx.fs.get<AppDoc>(`${C.tutorApplications}/${r.referredId}`);
    const agg = await ctx.fs.aggregate(C.recruitCommissions, { where: [["recruiterId", "==", userId], ["tutorId", "==", r.referredId], ["status", "==", "paid"]] }, [{ alias: "c", sumField: "commissionKobo" }, { alias: "n", count: true }]);
    const approved = app?.data.status === "approved" || (app?.data.grandfathered ?? false);
    return { name: users.get(r.referredId)?.displayName ?? "Member", stage: approved ? ("tutor" as const) : app ? ("applied" as const) : ("member" as const), commissionKobo: agg.c, sales: agg.n, joinedAt: r.createdAt.toISOString() };
  }));
  const rank = { tutor: 0, applied: 1, member: 2 } as const;
  items.sort((a, b) => rank[a.stage] - rank[b.stage] || b.commissionKobo - a.commissionKobo);
  return { code: makeReferralCode(userId), bps: parseRecruitBps(setting?.data.value), totalKobo: items.reduce((s, i) => s + i.commissionKobo, 0), items };
}
