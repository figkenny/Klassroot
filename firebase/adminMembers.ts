// Admin: look up members, suspend or remove them, make reset links, and see money per member.
import { HttpError } from "../helpers/HttpError";
import { accountState, validSuspensionEnd } from "../helpers/accountStatus";
import { INCOME_KINDS } from "../helpers/incomeRules";
import { safeOrigin } from "../helpers/passwordReset";
import { MOVED_KINDS, OFFSET_KINDS, SPEND_KINDS } from "../helpers/spendRules";
import { getUsers } from "./aliases";
import { auditWrite } from "./audit";
import type { UserDoc } from "./auth";
import { lastSeen } from "./chat";
import { C } from "./collections";
import type { Ctx } from "./context";
import { randomHex, sha256Hex } from "./crypto";
import type { WriteOp } from "./firestore";
import { readWallet, walletView } from "./money";
import { notify } from "./notify";
import { getUserStats } from "./profile";

type Actor = { id: number };
type FullUser = UserDoc & { createdAt?: Date | null; suspendedAt?: Date | null; removalReason?: string | null };
const iso = (d: Date | null | undefined) => (d ? new Date(d).toISOString() : null);
const count = (ctx: Ctx, coll: string, where: [string, "==" | "in" | ">", unknown][] = []) => ctx.fs.aggregate(coll, { where }, [{ alias: "n", count: true }]).then((x) => x.n);
const sum = (ctx: Ctx, coll: string, where: [string, "==" | "in", unknown][], field: string) => ctx.fs.aggregate(coll, { where }, [{ alias: "v", sumField: field }]).then((x) => x.v);
const chunk = async (ctx: Ctx, ops: WriteOp[]) => { for (let i = 0; i < ops.length; i += 400) await ctx.fs.commit(ops.slice(i, i + 400)); };

// ---- one member ----
export async function memberDetail(ctx: Ctx, id: number) {
  const d = await ctx.fs.get<FullUser>(`${C.users}/${id}`);
  if (!d) throw new HttpError(404, "Member not found");
  const u = d.data;
  const [profile, wallet, stats, tutor, agent, seen, recent, deposited, withdrawn, pending] = await Promise.all([
    ctx.fs.get<{ username?: string | null; state?: string | null; location?: string | null; phone?: string | null; occupation?: string | null; bio?: string | null }>(`userProfiles/${id}`),
    readWallet(ctx.fs, id), getUserStats(ctx, id),
    ctx.fs.get<{ status: string }>(`${C.tutorApplications}/${id}`), ctx.fs.get(`${C.supportAgents}/${id}`), lastSeen(ctx, id),
    ctx.fs.query<{ kind: string; amountKobo: number; note: string | null; createdAt: Date }>(C.ledger, { where: [["userId", "==", id]], orderBy: [["createdAt", "desc"]], limit: 10 }),
    sum(ctx, C.ledger, [["userId", "==", id], ["kind", "==", "deposit"]], "amountKobo"),
    sum(ctx, C.ledger, [["userId", "==", id], ["kind", "==", "withdrawal"]], "amountKobo"),
    sum(ctx, C.withdrawals, [["userId", "==", id], ["status", "==", "pending"]], "amountKobo"),
  ]);
  const [classesJoined, classesTaught, coursesEnrolled, coursesCreated, quizEntries, complaints, referrals] = await Promise.all([
    count(ctx, C.classEnrollments, [["studentId", "==", id]]), count(ctx, C.classrooms, [["tutorId", "==", id]]), count(ctx, C.courseEnrollments, [["studentId", "==", id]]),
    count(ctx, C.courses, [["creatorId", "==", id]]), count(ctx, C.quizEntries, [["userId", "==", id]]), count(ctx, C.supportTickets, [["userId", "==", id]]), count(ctx, C.referrals, [["referrerId", "==", id]]),
  ]);
  const p = profile?.data;
  return {
    id: u.id, name: u.displayName, email: u.email, role: u.role, accountType: u.accountType, avatarUrl: u.avatarUrl, joinedAt: iso(u.createdAt), lastSeenAt: seen,
    profile: { username: p?.username ?? null, state: p?.state ?? null, location: p?.location ?? null, phone: p?.phone ?? null, occupation: p?.occupation ?? null, bio: p?.bio ?? null },
    money: { balanceKobo: wallet.balanceKobo, withdrawableKobo: walletView(wallet).withdrawableKobo, depositedKobo: deposited, earnedKobo: stats.totalEarnedKobo, withdrawnKobo: Math.abs(withdrawn), pendingWithdrawalKobo: pending },
    activity: { classesJoined, classesTaught, coursesEnrolled, coursesCreated, certificates: stats.certificates, quizEntries, complaints, referrals },
    flags: { isTutor: tutor?.data.status === "approved", tutorStatus: tutor?.data.status ?? null, isAgent: !!agent },
    status: { state: accountState(u), suspendedUntil: iso(u.suspendedUntil), suspensionReason: u.suspensionReason ?? null, removedAt: iso(u.removedAt), removalReason: u.removalReason ?? null },
    recent: recent.map((r) => ({ id: r.data.createdAt.getTime(), kind: r.data.kind, amountKobo: r.data.amountKobo, note: r.data.note ?? null, createdAt: iso(r.data.createdAt)! })),
  };
}

// ---- the member list: newest first, with search and filters ----
const PAGE = 50;
export async function memberList(ctx: Ctx, input: { q: string; filter: "all" | "worker" | "employer" | "admin" | "tutor" | "agent"; page: number }) {
  const [all, workers, employers, admins, adminWorkers, adminEmployers, tutors, agents] = await Promise.all([
    count(ctx, C.users), count(ctx, C.users, [["accountType", "==", "worker"]]), count(ctx, C.users, [["accountType", "==", "employer"]]), count(ctx, C.users, [["role", "==", "admin"]]),
    count(ctx, C.users, [["role", "==", "admin"], ["accountType", "==", "worker"]]), count(ctx, C.users, [["role", "==", "admin"], ["accountType", "==", "employer"]]),
    count(ctx, C.tutorApplications, [["status", "==", "approved"]]), count(ctx, C.supportAgents),
  ]);
  const counts = { all, worker: workers - adminWorkers, employer: employers - adminEmployers, admin: admins, tutor: tutors, agent: agents };
  let rows: FullUser[];
  let total: number;
  if (!input.q && input.filter === "all") {
    rows = (await ctx.fs.query<FullUser>(C.users, { orderBy: [["id", "desc"]], limit: input.page * PAGE })).map((d) => d.data).slice((input.page - 1) * PAGE);
    total = counts.all;
  } else {
    let pool: FullUser[];
    if (input.filter === "tutor" || input.filter === "agent") {
      const ids = (await ctx.fs.query<{ userId: number }>(input.filter === "tutor" ? C.tutorApplications : C.supportAgents, { where: input.filter === "tutor" ? [["status", "==", "approved"]] : [], limit: 1000 })).map((d) => d.data.userId);
      pool = [...(await getUsers(ctx, ids)).values()] as FullUser[];
    } else {
      const where: [string, "==", unknown][] = input.filter === "admin" ? [["role", "==", "admin"]] : input.filter === "all" ? [] : [["accountType", "==", input.filter]];
      pool = (await ctx.fs.query<FullUser>(C.users, { where, orderBy: [["id", "desc"]], limit: 5000 })).map((d) => d.data);
      if (input.filter === "worker" || input.filter === "employer") pool = pool.filter((u) => u.role !== "admin");
    }
    const needle = input.q.toLowerCase();
    const hit = pool.filter((u) => !needle || u.displayName.toLowerCase().includes(needle) || u.email.toLowerCase().includes(needle)).sort((a, b) => b.id - a.id);
    total = hit.length;
    rows = hit.slice((input.page - 1) * PAGE, input.page * PAGE);
  }
  const ids = rows.map((r) => r.id);
  const [wallets, tutorDocs, agentDocs] = await Promise.all([
    Promise.all(ids.map((id) => readWallet(ctx.fs, id))),
    Promise.all(ids.map((id) => ctx.fs.get<{ status: string }>(`${C.tutorApplications}/${id}`))),
    Promise.all(ids.map((id) => ctx.fs.get(`${C.supportAgents}/${id}`))),
  ]);
  return {
    items: rows.map((r, i) => ({ id: r.id, name: r.displayName, email: r.email, role: r.role, accountType: r.accountType, avatarUrl: r.avatarUrl, joinedAt: iso(r.createdAt), balanceKobo: wallets[i].balanceKobo, isTutor: tutorDocs[i]?.data.status === "approved", isAgent: !!agentDocs[i], state: accountState(r), suspendedUntil: iso(r.suspendedUntil) })),
    total, page: input.page, pageSize: PAGE, counts,
  };
}

// ---- suspend, lift, remove ----
type StatusInput = { action: "suspend"; userId: number; until: string; reason: string } | { action: "lift"; userId: number } | { action: "remove"; userId: number; reason: string; confirmEmail: string };
export async function setMemberStatus(ctx: Ctx, actor: Actor, input: StatusInput) {
  if (input.userId === actor.id) throw new HttpError(400, "You can't do this to your own account.");
  const t = await ctx.fs.get<FullUser>(`${C.users}/${input.userId}`);
  if (!t) throw new HttpError(404, "Member not found");
  const target = t.data;
  if (target.role === "admin") throw new HttpError(403, "Admin accounts can't be suspended or removed here.");
  const state = accountState(target);
  if (state === "removed") throw new HttpError(409, "This account has already been removed.");
  const signOut = async () => (await ctx.fs.query(C.sessions, { where: [["userId", "==", target.id]], limit: 500 })).map((s) => ({ type: "delete" as const, path: s.path }));
  const now = new Date();
  if (input.action === "suspend") {
    const until = new Date(input.until);
    if (!validSuspensionEnd(until)) throw new HttpError(400, "Choose an end time in the future, no more than 2 years away.");
    await ctx.fs.commit([{ type: "update", path: t.path, data: { suspendedUntil: until, suspendedAt: now, suspensionReason: input.reason } }, auditWrite({ actorId: actor.id, action: "user_suspended", targetType: "user", targetId: target.id, detail: `${target.email} until ${until.toISOString()}: ${input.reason}`.slice(0, 300) })]);
    await chunk(ctx, await signOut());
    await notify(ctx, target.id, { type: "account", title: "Your account was suspended", body: `Until ${until.toLocaleDateString("en-NG", { timeZone: "Africa/Lagos" })}. Reason: ${input.reason}`.slice(0, 200) });
    return { ok: true as const, state: "suspended" as const };
  }
  if (input.action === "lift") {
    if (state !== "suspended") throw new HttpError(409, "This account isn't suspended.");
    await ctx.fs.commit([{ type: "update", path: t.path, data: { suspendedUntil: null, suspensionReason: null } }, auditWrite({ actorId: actor.id, action: "user_unsuspended", targetType: "user", targetId: target.id, detail: target.email })]);
    await notify(ctx, target.id, { type: "account", title: "Your suspension has been lifted", body: "You can use Klassroot again." });
    return { ok: true as const, state: "active" as const };
  }
  // remove for good: the money records and the email stay (so the person can't sign up again); the name and photo are wiped
  if (input.confirmEmail.toLowerCase() !== target.email.toLowerCase()) throw new HttpError(400, "The email you typed doesn't match this member's email.");
  if ((await count(ctx, C.withdrawals, [["userId", "==", target.id], ["status", "==", "pending"]])) > 0) throw new HttpError(409, "This member has a withdrawal waiting. Pay or reject it first, then remove the account.");
  const classes = await ctx.fs.query<{ id: number; startsAt: Date; durationMinutes: number }>(C.classrooms, { where: [["tutorId", "==", target.id], ["status", "==", "published"]], limit: 500 });
  const upcoming = classes.filter((c) => c.data.durationMinutes === 0 || c.data.startsAt.getTime() + c.data.durationMinutes * 60_000 > now.getTime());
  const withStudents = (await Promise.all(upcoming.map((c) => count(ctx, C.classEnrollments, [["classroomId", "==", c.data.id]])))).filter((n) => n > 0).length;
  if (withStudents > 0) throw new HttpError(409, `This tutor has ${withStudents} upcoming class${withStudents === 1 ? "" : "es"} with paid students. Refund those students first (Refunds tab), then remove the account.`);
  await ctx.fs.commit([
    { type: "update", path: t.path, data: { removedAt: now, removalReason: input.reason, suspendedUntil: null, displayName: "Removed user", avatarUrl: null } },
    { type: "delete", path: `${C.supportAgents}/${target.id}` }, { type: "delete", path: `${C.financeTeam}/${target.id}` },
    ...classes.map((c) => ({ type: "update" as const, path: c.path, data: { status: "closed" } })),
    auditWrite({ actorId: actor.id, action: "user_removed", targetType: "user", targetId: target.id, detail: `${target.email} (was ${target.displayName}): ${input.reason}`.slice(0, 300) }),
  ]);
  await chunk(ctx, await signOut());
  return { ok: true as const, state: "removed" as const };
}

// ---- a one-time reset link (for a member whose reset emails aren't arriving) ----
const RESET_HOURS = 24;
export async function makeResetLink(ctx: Ctx, actor: Actor, userId: number, request: Request) {
  const t = await ctx.fs.get<UserDoc>(`${C.users}/${userId}`);
  if (!t) throw new HttpError(404, "Member not found");
  if (t.data.role === "admin") throw new HttpError(400, "A reset link can't be made for an admin account here.");
  const token = randomHex(32);
  const now = new Date();
  await ctx.fs.transaction(async (tx) => {
    for (const old of await tx.query(C.passwordResets, { where: [["userId", "==", userId], ["usedAt", "==", null]], limit: 50 })) tx.write({ type: "update", path: old.path, data: { usedAt: now } });
    tx.write({ type: "set", path: `${C.passwordResets}/${await sha256Hex(token)}`, mustNotExist: true, data: { userId, createdAt: now, expiresAt: new Date(now.getTime() + RESET_HOURS * 3600_000), usedAt: null } });
    tx.write(auditWrite({ actorId: actor.id, action: "admin_reset_link", targetType: "user", targetId: userId, detail: `Reset link made for ${t.data.displayName}` }));
  });
  return { link: `${safeOrigin(request)}/reset-password?token=${token}`, expiresInHours: RESET_HOURS, name: t.data.displayName };
}

// ---- money per member ----
const KINDS = [...INCOME_KINDS, ...SPEND_KINDS, ...MOVED_KINDS, ...OFFSET_KINDS] as string[];
export async function moneyUser(ctx: Ctx, userId: number) {
  const u = await ctx.fs.get<UserDoc>(`${C.users}/${userId}`);
  if (!u) throw new HttpError(404, "Member not found");
  const rows = (await ctx.fs.query<{ kind: string; amountKobo: number; note: string | null; createdAt: Date }>(C.ledger, { where: [["userId", "==", userId]], orderBy: [["createdAt", "desc"]], limit: 5000 })).map((d) => d.data).filter((r) => KINDS.includes(r.kind));
  const byKind = new Map<string, number>();
  for (const r of rows) byKind.set(r.kind, (byKind.get(r.kind) ?? 0) + r.amountKobo);
  return { user: { id: u.data.id, name: u.data.displayName, email: u.data.email }, byKind: [...byKind].map(([kind, totalKobo]) => ({ kind, totalKobo })), entries: rows.slice(0, 100).map((r) => ({ id: r.createdAt.getTime(), kind: r.kind, amountKobo: r.amountKobo, note: r.note ?? null, createdAt: iso(r.createdAt)! })) };
}

const MONEY_PAGE = 20;
const spendKinds = new Set<string>([...SPEND_KINDS, ...OFFSET_KINDS.filter((k) => k !== "withdrawal_refund")]);
// Members with their total income and total spending (refunds netted off), biggest activity first. Reads the whole ledger: admin only.
export async function moneyUsers(ctx: Ctx, input: { q?: string; page?: number }) {
  const ledger = await ctx.fs.query<{ userId: number; kind: string; amountKobo: number }>(C.ledger, { limit: 200000 });
  const tot = new Map<number, { income: number; spent: number; moved: number }>();
  for (const { data: l } of ledger) {
    if (!KINDS.includes(l.kind)) continue;
    const t = tot.get(l.userId) ?? { income: 0, spent: 0, moved: 0 };
    if ((INCOME_KINDS as readonly string[]).includes(l.kind)) t.income += l.amountKobo;
    if (spendKinds.has(l.kind)) t.spent -= l.amountKobo;
    t.moved += Math.abs(l.amountKobo);
    tot.set(l.userId, t);
  }
  const users = await getUsers(ctx, [...tot.keys()]);
  const needle = (input.q ?? "").replace(/[%_\\]/g, "").toLowerCase();
  const rows = [...tot].filter(([id]) => users.has(id) && (!needle || users.get(id)!.email.toLowerCase().includes(needle) || users.get(id)!.displayName.toLowerCase().includes(needle))).sort((a, b) => b[1].moved - a[1].moved);
  const page = rows.slice((input.page ?? 0) * MONEY_PAGE, (input.page ?? 0) * MONEY_PAGE + MONEY_PAGE + 1);
  return { users: page.slice(0, MONEY_PAGE).map(([id, t]) => ({ userId: id, name: users.get(id)!.displayName, email: users.get(id)!.email, incomeKobo: t.income, spentKobo: Math.max(0, t.spent) })), hasMore: page.length > MONEY_PAGE };
}
