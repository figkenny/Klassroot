// Admin: teams (support, finance), private identities, settings, audit log and the points overview.
import { HttpError } from "../helpers/HttpError";
import { clampBps } from "../helpers/inviteRules";
import { KP_KOBO_PER_KP, KP_SUPPLY_CAP, dailyPool, lagosDay, seasonOf } from "../helpers/kpRules";
import { SETTING_TUTOR_RECRUIT_BPS, clampRecruitBps, parseRecruitBps } from "../helpers/tutorRecruitRules";
import { getUsers, lagosStarts } from "./aliases";
import { auditWrite } from "./audit";
import { C } from "./collections";
import type { Ctx } from "./context";
import { SETTING_INVITE_BPS, getInviteBps } from "./invites";
import { getKpRate, getKpSettings, setKpDailyPool, setKpRate, settleKpDays } from "./kp";
import { notify } from "./notify";
import { pickAgent } from "./support";
import type { UserDoc } from "./auth";

type Actor = { id: number };
const iso = (d: Date) => new Date(d).toISOString();
const byEmail = async (ctx: Ctx, email: string) => (await ctx.fs.query<UserDoc>(C.users, { where: [["emailLower", "==", email.trim().toLowerCase()]], limit: 1 }))[0]?.data;
const audit = (ctx: Ctx, a: { actorId: number; action: string; targetType: string; targetId: number | string; detail: string }) => ctx.fs.commit([auditWrite(a)]);
const setSetting = (ctx: Ctx, key: string, value: string) => ctx.fs.set(`${C.appSettings}/${key}`, { value });

// ---- support team ----
export async function addAgent(ctx: Ctx, actor: Actor, email: string) {
  const user = await byEmail(ctx, email);
  if (!user) throw new HttpError(404, "No member has that email yet. Ask them to sign up first, then add them.");
  if (user.role === "admin") throw new HttpError(400, "Admins already see every complaint.");
  try { await ctx.fs.set(`${C.supportAgents}/${user.id}`, { userId: user.id, addedBy: actor.id, createdAt: new Date() }, { mustNotExist: true }); }
  catch (e) { if (e instanceof Error && /already exists|ALREADY_EXISTS/i.test(e.message)) throw new HttpError(409, "They are already on the support team."); throw e; }
  await audit(ctx, { actorId: actor.id, action: "support.agent_added", targetType: "user", targetId: user.id, detail: user.displayName });
  await notify(ctx, user.id, { type: "support_team", title: "You joined the customer support team", body: "Complaints from members will be assigned to you. Open the Support desk to start.", link: "/support-desk" });
  return { name: user.displayName };
}
// Their unresolved complaints are handed to the remaining team (or back to the unassigned pool when nobody is left).
export async function removeAgent(ctx: Ctx, actor: Actor, userId: number) {
  if (!(await ctx.fs.get(`${C.supportAgents}/${userId}`))) throw new HttpError(404, "That person isn't on the support team.");
  await ctx.fs.delete(`${C.supportAgents}/${userId}`);
  const open = await ctx.fs.query<{ id: number }>(C.supportTickets, { where: [["assignedTo", "==", userId], ["status", "in", ["open", "in_progress"]]], limit: 500 });
  for (const t of open) {
    const next = await pickAgent(ctx);
    await ctx.fs.update(t.path, { assignedTo: next, updatedAt: new Date() });
    if (next) await notify(ctx, next, { type: "support", title: "A complaint was assigned to you", body: `Complaint #${t.data.id}`, link: "/support-desk" });
  }
  await audit(ctx, { actorId: actor.id, action: "support.agent_removed", targetType: "user", targetId: userId, detail: `${open.length} open complaints reassigned` });
  await notify(ctx, userId, { type: "support_team", title: "You left the customer support team", body: "You no longer receive member complaints." });
  return { reassigned: open.length };
}
export async function listAgents(ctx: Ctx) {
  const rows = await ctx.fs.query<{ userId: number; createdAt: Date }>(C.supportAgents, { limit: 200 });
  const users = await getUsers(ctx, rows.map((r) => r.data.userId));
  const items = await Promise.all(rows.filter((r) => users.has(r.data.userId)).map(async (r) => {
    const count = (extra: [string, "==" | "in", unknown][]) => ctx.fs.aggregate(C.supportTickets, { where: [["assignedTo", "==", r.data.userId], ...extra] }, [{ alias: "n", count: true }]).then((x) => x.n);
    const [open, resolved] = await Promise.all([count([["status", "in", ["open", "in_progress"]]]), count([["status", "==", "resolved"]])]);
    const u = users.get(r.data.userId)!;
    return { userId: u.id, name: u.displayName, email: u.email, open, resolved, since: iso(r.data.createdAt), at: r.data.createdAt.getTime() };
  }));
  return { items: items.sort((a, b) => a.at - b.at).map(({ at: _at, ...x }) => x) };
}

// ---- finance team ----
export async function addFinanceMember(ctx: Ctx, actor: Actor, input: { email: string; role: "head" | "member" }) {
  const user = await byEmail(ctx, input.email);
  if (!user) throw new HttpError(404, "No member has that email yet. Ask them to sign up first, then add them.");
  if (user.role === "admin") throw new HttpError(400, "Admins already have full access to Finance.");
  await ctx.fs.transaction(async (tx) => {
    const cur = await tx.get<{ createdAt: Date }>(`${C.financeTeam}/${user.id}`);
    // only one head at a time: the previous head becomes an ordinary member
    if (input.role === "head") for (const h of await tx.query(C.financeTeam, { where: [["role", "==", "head"]], limit: 10 })) if ((h.data as { userId: number }).userId !== user.id) tx.write({ type: "update", path: h.path, data: { role: "member" } });
    tx.write({ type: "set", path: `${C.financeTeam}/${user.id}`, data: { userId: user.id, role: input.role, addedBy: actor.id, createdAt: cur?.data.createdAt ?? new Date() } });
    tx.write(auditWrite({ actorId: actor.id, action: input.role === "head" ? "finance.head_set" : "finance.member_added", targetType: "user", targetId: user.id, detail: user.displayName }));
  });
  await notify(ctx, user.id, input.role === "head"
    ? { type: "finance_team", title: "You are now the Head of Finance", body: "All withdrawal requests now come to you for payment. Open Finance to start.", link: "/finance" }
    : { type: "finance_team", title: "You joined the Finance Department", body: "You can see withdrawal requests and handle payment complaints. Open Finance to start.", link: "/finance" });
  return { name: user.displayName, role: input.role };
}
export async function removeFinanceMember(ctx: Ctx, actor: Actor, userId: number) {
  if (!(await ctx.fs.get(`${C.financeTeam}/${userId}`))) throw new HttpError(404, "That person isn't in the Finance Department.");
  await ctx.fs.delete(`${C.financeTeam}/${userId}`);
  await audit(ctx, { actorId: actor.id, action: "finance.member_removed", targetType: "user", targetId: userId, detail: "" });
  await notify(ctx, userId, { type: "finance_team", title: "You left the Finance Department", body: "You no longer have access to withdrawals." });
  return { ok: true as const };
}
export async function listFinanceTeam(ctx: Ctx) {
  const rows = await ctx.fs.query<{ userId: number; role: string; createdAt: Date }>(C.financeTeam, { limit: 200 });
  const users = await getUsers(ctx, rows.map((r) => r.data.userId));
  const items = rows.filter((r) => users.has(r.data.userId)).sort((a, b) => a.data.createdAt.getTime() - b.data.createdAt.getTime())
    .map((r) => ({ userId: r.data.userId, name: users.get(r.data.userId)!.displayName, email: users.get(r.data.userId)!.email, role: r.data.role === "head" ? ("head" as const) : ("member" as const), since: iso(r.data.createdAt) }));
  return { items: items.sort((a, b) => (a.role === b.role ? 0 : a.role === "head" ? -1 : 1)) };
}

// ---- private identities ----
export async function setAlias(ctx: Ctx, actor: Actor, input: { email: string; alias: string | null }) {
  const u = await byEmail(ctx, input.email);
  if (!u) throw new HttpError(404, "No member has that email address.");
  if (u.role === "admin") throw new HttpError(400, "Admin accounts already appear as Klassroot.");
  if (input.alias === null) await ctx.fs.delete(`${C.staffAliases}/${u.id}`);
  else {
    const cur = await ctx.fs.get<{ createdAt: Date }>(`${C.staffAliases}/${u.id}`);
    await ctx.fs.set(`${C.staffAliases}/${u.id}`, { userId: u.id, alias: input.alias, setBy: actor.id, createdAt: cur?.data.createdAt ?? new Date() });
  }
  await audit(ctx, { actorId: actor.id, action: input.alias === null ? "private_identity_removed" : "private_identity_set", targetType: "user", targetId: u.id, detail: input.alias ?? "" });
  return { ok: true as const, name: u.displayName };
}
export async function listAliases(ctx: Ctx) {
  const rows = await ctx.fs.query<{ userId: number; alias: string; createdAt?: Date }>(C.staffAliases, { limit: 200 });
  const users = await getUsers(ctx, rows.map((r) => r.data.userId ?? Number(r.id)));
  const [agents, fin] = await Promise.all([ctx.fs.query<{ userId: number }>(C.supportAgents, { limit: 300 }), ctx.fs.query<{ userId: number }>(C.financeTeam, { limit: 300 })]);
  const a = new Set(agents.map((x) => x.data.userId)), f = new Set(fin.map((x) => x.data.userId));
  return { items: rows.sort((x, y) => (y.data.createdAt?.getTime() ?? 0) - (x.data.createdAt?.getTime() ?? 0)).filter((r) => users.has(r.data.userId ?? Number(r.id))).map((r) => { const id = r.data.userId ?? Number(r.id); const u = users.get(id)!; return { userId: id, name: u.displayName, email: u.email, alias: r.data.alias, isAgent: a.has(id), isFinance: f.has(id) }; }) };
}

// ---- settings ----
export const inviteSetting = async (ctx: Ctx) => ({ percent: (await getInviteBps(ctx)) / 100 });
export async function setInviteSetting(ctx: Ctx, actor: Actor, percent: number) {
  const bps = clampBps(Math.round(percent * 100));
  await setSetting(ctx, SETTING_INVITE_BPS, String(bps));
  await audit(ctx, { actorId: actor.id, action: "invite_commission_set", targetType: "setting", targetId: 0, detail: `${bps / 100}%` });
  return { ok: true as const };
}
export async function recruitSetting(ctx: Ctx) {
  return { percent: parseRecruitBps((await ctx.fs.get<{ value: string }>(`${C.appSettings}/${SETTING_TUTOR_RECRUIT_BPS}`))?.data.value) / 100 };
}
export async function setRecruitSetting(ctx: Ctx, actor: Actor, percent: number) {
  const bps = clampRecruitBps(Math.round(percent * 100));
  await setSetting(ctx, SETTING_TUTOR_RECRUIT_BPS, String(bps));
  await audit(ctx, { actorId: actor.id, action: "tutor_recruit_commission_set", targetType: "setting", targetId: 0, detail: `${bps / 100}%` });
  return { ok: true as const };
}
export async function setReferralReward(ctx: Ctx, actor: Actor, rewardKobo: number) {
  const prev = (await ctx.fs.get<{ value: string }>(`${C.appSettings}/referral_reward_kobo`))?.data.value ?? "0";
  await ctx.fs.commit([{ type: "set", path: `${C.appSettings}/referral_reward_kobo`, data: { value: String(rewardKobo) } }, auditWrite({ actorId: actor.id, action: "settings.referral_reward", targetType: "setting", targetId: "referral_reward_kobo", detail: `from ${prev} to ${rewardKobo} kobo` })]);
  return { ok: true as const };
}
export async function setPaymentInstructions(ctx: Ctx, text: string) { await setSetting(ctx, "payment_instructions", text); return { ok: true as const }; }
export async function setKpPool(ctx: Ctx, actor: Actor, dailyPoolKp: number) {
  await setKpDailyPool(ctx, dailyPoolKp);
  await audit(ctx, { actorId: actor.id, action: "kp.pool_set", targetType: "kp", targetId: "pool", detail: `${dailyPoolKp} KP a day in season 1` });
  return { ok: true as const };
}
export async function setKpRateAdmin(ctx: Ctx, actor: Actor, rate: number) {
  await setKpRate(ctx, rate);
  await audit(ctx, { actorId: actor.id, action: "kp.rate_set", targetType: "kp", targetId: "rate", detail: `₦${rate} to $1 for showing points in dollars` });
  return { ok: true as const };
}

// ---- audit log (read-only: rows are never edited or deleted through the app) ----
export async function auditList(ctx: Ctx) {
  const rows = await ctx.fs.query<{ actorId: number; action: string; targetType: string | null; targetId: string | number | null; detail: string | null; createdAt: Date; id?: number }>(C.auditLog, { orderBy: [["createdAt", "desc"]], limit: 100 });
  const users = await getUsers(ctx, rows.map((r) => r.data.actorId));
  return { items: rows.map((r) => ({ id: r.data.id ?? r.data.createdAt.getTime(), action: r.data.action, actorName: users.get(r.data.actorId)?.displayName ?? null, targetType: r.data.targetType ?? null, targetId: r.data.targetId == null ? null : String(r.data.targetId), detail: r.data.detail || null, createdAt: iso(r.data.createdAt) })) };
}

// ---- points overview ----
export async function kpAdminOverview(ctx: Ctx) {
  await settleKpDays(ctx);
  const { launchDay, basePool } = await getKpSettings(ctx);
  const s = seasonOf(lagosDay(), launchDay);
  const [issued, ledger, days, rate] = await Promise.all([
    ctx.fs.aggregate("kpDays", { where: [["status", "==", "done"]] }, [{ alias: "v", sumField: "emitted" }]),
    ctx.fs.query<{ userId: number; amount: number }>(C.kpLedger, { limit: 200000 }),
    ctx.fs.query<{ day: string; season: number; pool: number; issued: number; expired: number; participants: number; noSale: boolean }>("kpDays", { orderBy: [["day", "desc"]], limit: 14 }),
    getKpRate(ctx),
  ]);
  const bal = new Map<number, number>();
  for (const l of ledger) bal.set(l.data.userId, (bal.get(l.data.userId) ?? 0) + l.data.amount);
  const st = lagosStarts();
  const sumUsed = (since?: Date) => ctx.fs.aggregate(C.classEnrollments, { where: since ? [["createdAt", ">=", since]] : [] }, [{ alias: "v", sumField: "kpUsed" }]).then((x) => x.v);
  const [today, month, all, used, paid] = await Promise.all([
    sumUsed(st.today), sumUsed(st.month), sumUsed(),
    ctx.fs.aggregate(C.classEnrollments, { where: [["kpUsed", ">", 0]] }, [{ alias: "n", count: true }]).then((x) => x.n),
    ctx.fs.aggregate(C.classEnrollments, { where: [["priceKobo", ">", 0]] }, [{ alias: "n", count: true }]).then((x) => x.n),
  ]);
  return {
    launchDay, basePool, ngnPerUsd: rate, season: s.season + 1, dayOfSeason: s.dayOfSeason, todayPool: dailyPool(s.season, basePool),
    issued: issued.v, cap: KP_SUPPLY_CAP, holders: [...bal.values()].filter((v) => v > 0).length, inCirculation: [...bal.values()].reduce((a, b) => a + b, 0),
    discounts: { todayKobo: today * KP_KOBO_PER_KP, monthKobo: month * KP_KOBO_PER_KP, allKobo: all * KP_KOBO_PER_KP, classesAll: used, classesAllPaid: paid },
    days: days.map((d) => ({ day: String(d.data.day).slice(0, 10), season: d.data.season, pool: d.data.pool, issued: d.data.issued, expired: d.data.expired, participants: d.data.participants, noSale: d.data.noSale === true })),
  };
}
