// Klassroot Points (KP): the daily Proof of Learning share-out, lock bonus, credibility and season expiry.
// Nothing runs on a timer: finished days are settled the first time anyone opens the points screen (safe to repeat).
// Settlement writes use fixed document IDs ("{day}_{kind}_{userId}"), so running a day twice never pays anyone twice.
//   kpDays/{YYYY-MM-DD}       one record per settled day (status "settling" while it is being written, then "done")
//   kpLedger/{id}             points earned / spent / expired; kpLocks/{id} locked points; kpCredibility/{userId}_{day}
import { HttpError } from "../helpers/HttpError";
import { KP_CREDIBILITY_SHARE_PERCENT, KP_DEFAULT_DAILY_POOL, KP_SEASON_DAYS, KP_SUPPLY_CAP, NGN_PER_USD, addDays, allocate, clampToCap, credibilityLevel, dailyPool, expiryOf, lagosDay, lockMultiplier, seasonOf, splitPool } from "../helpers/kpRules";
import { getUsers } from "./aliases";
import { C } from "./collections";
import type { Ctx } from "./context";
import { credibilityOf } from "./profile";

const DAY_MS = 24 * 3600_000;
const SETTING = { launch: "kp_launch_day", pool: "kp_daily_pool", rate: "kp_ngn_per_usd" };
const bounds = (day: string) => { const start = new Date(`${day}T00:00:00+01:00`); return { start, end: new Date(start.getTime() + DAY_MS) }; };
const setting = async (ctx: Ctx, key: string) => (await ctx.fs.get<{ value: string }>(`${C.appSettings}/${key}`))?.data.value;

export async function getKpSettings(ctx: Ctx): Promise<{ launchDay: string; basePool: number }> {
  let launch = await setting(ctx, SETTING.launch);
  if (!launch) {
    launch = lagosDay();
    try { await ctx.fs.set(`${C.appSettings}/${SETTING.launch}`, { value: launch }, { mustNotExist: true }); }
    catch { launch = (await setting(ctx, SETTING.launch)) ?? launch; }
  }
  const base = Number(await setting(ctx, SETTING.pool));
  return { launchDay: launch, basePool: Number.isFinite(base) && base >= 0 ? Math.floor(base) : KP_DEFAULT_DAILY_POOL };
}
// Naira per US dollar used to show points in dollars (admin-editable; display only)
export async function getKpRate(ctx: Ctx): Promise<number> {
  const v = Number(await setting(ctx, SETTING.rate));
  return Number.isFinite(v) && v > 0 ? v : NGN_PER_USD;
}
export const setKpRate = (ctx: Ctx, rate: number) => ctx.fs.set(`${C.appSettings}/${SETTING.rate}`, { value: String(rate) });
export const setKpDailyPool = (ctx: Ctx, pool: number) => ctx.fs.set(`${C.appSettings}/${SETTING.pool}`, { value: String(Math.floor(pool)) });

export async function kpBalances(ctx: Ctx, userId: number): Promise<{ balance: number; locked: number; available: number }> {
  const [b, l] = await Promise.all([
    ctx.fs.aggregate(C.kpLedger, { where: [["userId", "==", userId]] }, [{ alias: "v", sumField: "amount" }]),
    ctx.fs.aggregate(C.kpLocks, { where: [["userId", "==", userId], ["unlockAt", ">", new Date()]] }, [{ alias: "v", sumField: "amount" }]),
  ]);
  return { balance: b.v, locked: l.v, available: Math.max(0, b.v - l.v) };
}

// ---- what each member did on one Lagos day ----
type Item = { userId: number; source: string; pts: number; free: boolean };
const CAPS: Record<string, number> = { progress: 50, quiz: 50, classQuiz: 50, exam: 60, post: 15, pq: 50, chat: 20 };
type Doc = Record<string, unknown>;
const inRange = (field: string, start: Date, end: Date): [string, "<" | ">=", unknown][] => [[field, ">=", start], [field, "<", end]];
const chunks = <T,>(a: T[], n: number) => Array.from({ length: Math.ceil(a.length / n) }, (_, i) => a.slice(i * n, i * n + n));

async function chatItems(ctx: Ctx, start: Date, end: Date): Promise<Item[]> {
  const items: Item[] = [];
  const dms = (await ctx.fs.query<{ senderId: number; recipientId: number; body: string; deletedAt: Date | null }>(C.messages, { where: inRange("createdAt", start, end), limit: 20000 })).map((d) => d.data).filter((m) => !m.deletedAt && m.body.trim().length >= 3);
  // a private message only counts once the other person has written back at some point
  const pairs = new Map<string, { a: number; b: number }>();
  for (const m of dms) pairs.set(`${m.senderId}>${m.recipientId}`, { a: m.senderId, b: m.recipientId });
  const answered = new Map<string, boolean>();
  await Promise.all([...pairs].map(async ([k, { a, b }]) => {
    const back = await ctx.fs.query(C.messages, { where: [["senderId", "==", b], ["recipientId", "==", a], ["deletedAt", "==", null]], limit: 1 });
    answered.set(k, back.length > 0);
  }));
  for (const m of dms) if (answered.get(`${m.senderId}>${m.recipientId}`)) items.push({ userId: m.senderId, source: "chat", pts: 1, free: true });
  // a group message only counts when someone else in the group also wrote that day
  const gms = (await ctx.fs.query<{ groupId: number; senderId: number; body: string; deletedAt: Date | null }>(C.groupMessages, { where: inRange("createdAt", start, end), limit: 20000 })).map((d) => d.data).filter((m) => !m.deletedAt);
  for (const m of gms) {
    if (m.body.trim().length >= 3 && gms.some((o) => o.groupId === m.groupId && o.senderId !== m.senderId)) items.push({ userId: m.senderId, source: "chat", pts: 1, free: true });
  }
  return items;
}

export async function dayItems(ctx: Ctx, day: string): Promise<Item[]> {
  const { start, end } = bounds(day);
  const q = <T = Doc>(coll: string, field: string) => ctx.fs.query<T>(coll, { where: inRange(field, start, end), limit: 20000 }).then((r) => r.map((d) => d.data));
  const [progress, quizzes, classAttempts, exams, posts, pqs, chat] = await Promise.all([
    q<{ enrollmentId: number }>(C.lessonProgress, "completedAt"),
    q<{ enrollmentId: number; studentId: number; score: number | null; total: number }>("lessonQuizAttempts", "submittedAt"),
    q<{ classroomId: number; studentId: number; score: number | null; total: number | null }>(C.classroomAttempts, "submittedAt"),
    q<{ enrollmentId: number; studentId: number; passed: boolean }>(C.examAttempts, "submittedAt"),
    q<{ classroomId: number; authorId: number }>(C.classroomPosts, "createdAt"),
    q<{ userId: number; correct: number | null; total: number }>("pqAttempts", "submittedAt"),
    chatItems(ctx, start, end),
  ]);
  // course enrollments (for who did it, and whether the course was free) and class enrollments (free or paid)
  const eids = Array.from(new Set([...progress, ...quizzes, ...exams].map((r) => r.enrollmentId)));
  const enr = new Map<number, { studentId: number; priceKobo: number }>();
  for (const part of chunks(eids, 30)) for (const d of await ctx.fs.query<{ id: number; studentId: number; priceKobo: number }>(C.courseEnrollments, { where: [["id", "in", part]] })) enr.set(d.data.id, d.data);
  const classFree = new Map<string, boolean>();
  const classKeys = Array.from(new Set([...classAttempts.map((a) => `${a.classroomId}_${a.studentId}`), ...posts.map((p) => `${p.classroomId}_${p.authorId}`)]));
  await Promise.all(classKeys.map(async (k) => { const e = await ctx.fs.get<{ priceKobo: number }>(`${C.classEnrollments}/${k}`); if (e) classFree.set(k, e.data.priceKobo === 0); }));

  const items: Item[] = [];
  for (const p of progress) { const e = enr.get(p.enrollmentId); if (e) items.push({ userId: e.studentId, source: "progress", pts: 5, free: e.priceKobo === 0 }); }
  for (const a of quizzes) { const e = enr.get(a.enrollmentId); if (a.total > 0 && a.score != null) items.push({ userId: a.studentId, source: "quiz", pts: Math.floor((a.score * 10) / a.total), free: e?.priceKobo === 0 }); }
  for (const a of classAttempts) if (a.total && a.total > 0 && a.score != null) items.push({ userId: a.studentId, source: "classQuiz", pts: Math.floor((a.score * 10) / a.total), free: classFree.get(`${a.classroomId}_${a.studentId}`) === true });
  for (const x of exams) if (x.passed) { const e = enr.get(x.enrollmentId); items.push({ userId: x.studentId, source: "exam", pts: 30, free: e?.priceKobo === 0 }); }
  for (const p of posts) items.push({ userId: p.authorId, source: "post", pts: 5, free: classFree.get(`${p.classroomId}_${p.authorId}`) === true, });
  for (const a of pqs) if (a.total > 0 && a.correct != null) items.push({ userId: a.userId, source: "pq", pts: Math.floor((a.correct * 10) / a.total), free: false });
  return [...items, ...chat];
}

// Adds up each member's items with a daily cap per kind. Admins don't take part.
async function tally(ctx: Ctx, items: Item[], freeOnly: boolean): Promise<Map<number, number>> {
  const raw = new Map<string, number>();
  for (const i of items) {
    if (freeOnly && !i.free) continue;
    // class posts and quizzes only count for a member who is enrolled in that class (a tutor's own posts do not)
    raw.set(`${i.userId}|${i.source}`, (raw.get(`${i.userId}|${i.source}`) ?? 0) + i.pts);
  }
  const per = new Map<number, number>();
  for (const [k, v] of raw) { const [u, s] = k.split("|"); per.set(Number(u), (per.get(Number(u)) ?? 0) + Math.min(v, CAPS[s])); }
  const users = await getUsers(ctx, [...per.keys()]);
  const out = new Map<number, number>();
  for (const [u, pts] of per) if (pts > 0 && users.has(u) && users.get(u)!.role !== "admin") out.set(u, pts);
  return out;
}
export const scoresForDay = async (ctx: Ctx, day: string) => tally(ctx, await dayItems(ctx, day), false);

// Was there a paid sale (class, paid course or paid job) on this Lagos day?
export async function hadPaidSale(ctx: Ctx, day: string): Promise<boolean> {
  const { start, end } = bounds(day);
  for (const coll of [C.classEnrollments, C.courseEnrollments]) {
    const rows = await ctx.fs.query<{ priceKobo: number }>(coll, { where: inRange("createdAt", start, end), limit: 5000 });
    if (rows.some((r) => r.data.priceKobo > 0)) return true;
  }
  return (await ctx.fs.query(C.jobs, { where: inRange("paidAt", start, end), limit: 1 })).length > 0;
}

// ---- settling a finished day ----
type KpDay = { day: string; season: number; pool: number; issued: number; expired: number; emitted: number; participants: number; noSale: boolean; status?: "settling" | "done"; claimedAt?: Date; settledAt?: Date };
const commitAll = async (ctx: Ctx, ops: { path: string; data: Doc }[]) => { for (const part of chunks(ops, 400)) await ctx.fs.commit(part.map((o) => ({ type: "set" as const, path: o.path, data: o.data }))); };

async function settleDay(ctx: Ctx, day: string, launchDay: string, basePool: number): Promise<void> {
  const { season, isFirstDay } = seasonOf(day, launchDay);
  const existing = await ctx.fs.get<KpDay>(`kpDays/${day}`);
  if (existing && existing.data.status !== "settling") return; // already settled
  if (existing && Date.now() - (existing.data.claimedAt?.getTime() ?? 0) < 5 * 60_000) return; // someone is settling it right now
  const claim: KpDay = { day, season, pool: 0, issued: 0, expired: 0, emitted: 0, participants: 0, noSale: false, status: "settling", claimedAt: new Date() };
  try { await ctx.fs.set(`kpDays/${day}`, claim as unknown as Doc, existing ? {} : { mustNotExist: true }); } catch { return; }
  const now = new Date();

  // new season: a tenth of everyone's unlocked points expires and goes back into the pool
  let expired = 0;
  const ledger: { path: string; data: Doc }[] = [];
  if (isFirstDay && season > 0) {
    const all = await ctx.fs.query<{ userId: number; amount: number; kind: string; day: string | null }>(C.kpLedger, { limit: 200000 });
    const bal = new Map<number, number>();
    for (const d of all) if (!(d.data.kind === "expire" && d.data.day === day)) bal.set(d.data.userId, (bal.get(d.data.userId) ?? 0) + d.data.amount);
    const locks = await ctx.fs.query<{ userId: number; amount: number; unlockAt: Date }>(C.kpLocks, { where: [["unlockAt", ">", now]], limit: 50000 });
    const locked = new Map<number, number>();
    for (const l of locks) locked.set(l.data.userId, (locked.get(l.data.userId) ?? 0) + l.data.amount);
    for (const [userId, b] of bal) {
      const amount = expiryOf(b - (locked.get(userId) ?? 0));
      if (b > 0 && amount > 0) { expired += amount; ledger.push({ path: `${C.kpLedger}/${day}_expire_${userId}`, data: { userId, kind: "expire", amount: -amount, note: `Season ${season + 1} began: unused points expired`, day, season, createdAt: now } }); }
    }
  }

  const items = await dayItems(ctx, day);
  const finish = async (d: Partial<KpDay>) => ctx.fs.set(`kpDays/${day}`, { ...claim, ...d, emitted: (d.pool ?? 0) - (d.expired ?? 0), status: "done", settledAt: new Date() } as unknown as Doc);

  // A day with no paid sale gives nobody spendable points: the day's share-out becomes credibility instead
  if (!(await hadPaidSale(ctx, day))) {
    const credit = allocate(splitPool(dailyPool(season, basePool)).activity, await tally(ctx, items, false));
    await commitAll(ctx, [...ledger, ...[...credit].map(([userId, points]) => ({ path: `${C.kpCredibility}/${userId}_${day}`, data: { userId, day, points } }))]);
    await finish({ pool: expired, issued: 0, expired, participants: credit.size, noSale: true });
    return;
  }
  // never issue more than the cap (points recycled from expiry are not new supply)
  const emitted = (await ctx.fs.aggregate("kpDays", { where: [["status", "==", "done"]] }, [{ alias: "v", sumField: "emitted" }])).v;
  const pool = clampToCap(dailyPool(season, basePool), emitted) + expired;
  const { activity, lock } = splitPool(pool);
  const scores = await tally(ctx, items, false);
  const shares = allocate(activity, scores);
  const { start, end } = bounds(day);
  const locks = await ctx.fs.query<{ userId: number; amount: number; periodDays: number; lockedAt: Date; unlockAt: Date }>(C.kpLocks, { where: [["unlockAt", ">=", end]], limit: 50000 });
  const weights = new Map<number, number>();
  for (const l of locks) if (l.data.lockedAt <= start) weights.set(l.data.userId, (weights.get(l.data.userId) ?? 0) + l.data.amount * lockMultiplier(l.data.periodDays));
  const bonus = allocate(lock, weights);
  // on sale days, 40% of each member's activity share goes to credibility instead of spendable points; points from free courses go wholly to credibility
  const free = await tally(ctx, items, true);
  const cred: { path: string; data: Doc }[] = [];
  const earned: { path: string; data: Doc }[] = [];
  for (const [userId, amount] of shares) {
    const total = scores.get(userId) ?? 0;
    const freeAmt = total > 0 ? Math.floor(amount * Math.min(1, (free.get(userId) ?? 0) / total)) : 0;
    const c = freeAmt + Math.floor(((amount - freeAmt) * KP_CREDIBILITY_SHARE_PERCENT) / 100);
    if (c > 0) cred.push({ path: `${C.kpCredibility}/${userId}_${day}`, data: { userId, day, points: c } });
    if (amount - c > 0) earned.push({ path: `${C.kpLedger}/${day}_earn_${userId}`, data: { userId, kind: "earn", amount: amount - c, note: "Proof of Learning", day, season, createdAt: now } });
  }
  const bonusRows = [...bonus].map(([userId, amount]) => ({ path: `${C.kpLedger}/${day}_lock_bonus_${userId}`, data: { userId, kind: "lock_bonus", amount, note: "Lock bonus", day, season, createdAt: now } as Doc }));
  await commitAll(ctx, [...ledger, ...cred, ...earned, ...bonusRows]);
  const issued = [...earned, ...bonusRows].reduce((a, e) => a + (e.data.amount as number), 0);
  await finish({ pool, issued, expired, participants: new Set([...earned, ...bonusRows].map((e) => e.data.userId)).size });
}

// Settle every finished day that has not been settled yet (at most 15 per call; the rest on the next call).
export async function settleKpDays(ctx: Ctx): Promise<void> {
  const { launchDay, basePool } = await getKpSettings(ctx);
  const yesterday = addDays(lagosDay(), -1);
  const done = new Set((await ctx.fs.query<KpDay>("kpDays", { where: [["day", ">=", launchDay]], limit: 3000 })).filter((d) => d.data.status !== "settling").map((d) => d.data.day));
  let n = 0;
  for (let d = launchDay; d <= yesterday && n < 15; d = addDays(d, 1)) {
    if (done.has(d)) continue;
    await settleDay(ctx, d, launchDay, basePool);
    n++;
  }
}

// ---- the member's points screen, and locking ----
export async function kpSummary(ctx: Ctx, actor: { id: number }) {
  await settleKpDays(ctx);
  const { launchDay, basePool } = await getKpSettings(ctx);
  const today = lagosDay();
  const s = seasonOf(today, launchDay);
  const pool = dailyPool(s.season, basePool);
  const [bal, scores, hasSale, cred, issued, locks, recent, rate] = await Promise.all([
    kpBalances(ctx, actor.id), scoresForDay(ctx, today), hadPaidSale(ctx, today), credibilityOf(ctx, actor.id),
    ctx.fs.aggregate("kpDays", { where: [["status", "==", "done"]] }, [{ alias: "v", sumField: "emitted" }]),
    ctx.fs.query<{ id?: number; amount: number; periodDays: number; unlockAt: Date }>(C.kpLocks, { where: [["userId", "==", actor.id], ["unlockAt", ">", new Date()]], orderBy: [["unlockAt", "asc"]], limit: 100 }),
    ctx.fs.query<{ id?: number; kind: string; amount: number; note: string | null; day: string | null; createdAt: Date }>(C.kpLedger, { where: [["userId", "==", actor.id]], orderBy: [["createdAt", "desc"]], limit: 40 }),
    getKpRate(ctx),
  ]);
  const my = scores.get(actor.id) ?? 0;
  const total = [...scores.values()].reduce((a, b) => a + b, 0);
  const lvl = credibilityLevel(cred);
  const numId = (d: { id: string; data: { id?: number } }) => d.data.id ?? (Number.parseInt(d.id.replace(/\D/g, "").slice(0, 12), 10) || 0);
  return {
    ...bal, ngnPerUsd: rate,
    season: { number: s.season + 1, dayOfSeason: s.dayOfSeason, daysLeft: s.daysLeft, length: KP_SEASON_DAYS, dailyPool: pool, nextDailyPool: dailyPool(s.season + 1, basePool) },
    today: { myScore: my, totalScore: total, estimatedKp: total > 0 ? Math.floor((splitPool(pool).activity * my) / total) : 0, hasSale },
    credibility: { score: cred, level: lvl.name, next: lvl.next },
    supply: { issued: issued.v, cap: KP_SUPPLY_CAP },
    locks: locks.map((l) => ({ id: numId(l), amount: l.data.amount, periodDays: l.data.periodDays, unlockAt: new Date(l.data.unlockAt).toISOString() })),
    recent: recent.map((r) => ({ id: numId(r), kind: r.data.kind, amount: r.data.amount, note: r.data.note ?? null, day: r.data.day ? String(r.data.day).slice(0, 10) : null, createdAt: new Date(r.data.createdAt).toISOString() })),
  };
}

// Lock some points for 1, 7, 30 or 90 days to share in the lock bonus. Locked points cannot be spent until the lock ends.
export async function lockKp(ctx: Ctx, actor: { id: number }, input: { amount: number; days: number }) {
  // a small guard document makes two lock requests from the same person take turns
  await ctx.fs.transaction(async (tx) => {
    await tx.get(`kpGuards/${actor.id}`);
    const bal = await kpBalances(ctx, actor.id);
    if (bal.available < input.amount) throw new HttpError(400, "You don't have that many free points.");
    const now = new Date();
    tx.write({ type: "set", path: `kpGuards/${actor.id}`, data: { at: now } }, { type: "set", path: `${C.kpLocks}/${crypto.randomUUID().replace(/-/g, "")}`, data: { userId: actor.id, amount: input.amount, periodDays: input.days, lockedAt: now, unlockAt: new Date(now.getTime() + input.days * DAY_MS) } });
  });
  return { ok: true as const };
}
