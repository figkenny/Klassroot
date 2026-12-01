// Customer support: complaints and disputes from members, handled by the support team (and admins),
// plus payment complaints that a representative passes on to the Finance Department.
import { ADMIN_PUBLIC_NAME, publicName } from "../helpers/publicName";
import { HttpError } from "../helpers/HttpError";
import { getAliases, getUsers, shownName } from "./aliases";
import { auditWrite } from "./audit";
import { C } from "./collections";
import type { Ctx } from "./context";
import { nextNumericId } from "./counters";
import { requireFinance } from "./finance";
import { notificationWrite, notify, notifyAdmins, notifyFinanceTeam } from "./notify";

type Actor = { id: number; role: string; displayName: string };
type Ticket = { id: number; userId: number; kind: string; category: string; subject: string; message: string; submissionId: number | null; status: string; assignedTo: number | null; resolvedBy: number | null; resolvedAt: Date | null; createdAt: Date; updatedAt: Date };
type TicketMsg = { id: number; ticketId: number; authorId: number; body: string; isStaff: boolean; createdAt: Date };
const tPath = (id: number) => `${C.supportTickets}/${id}`;
const OPEN = ["open", "in_progress"];
const iso = (d: Date) => new Date(d).toISOString();
const snippet = (s: string) => (s.length > 120 ? s.slice(0, 120) + "…" : s);

export const isSupportAgent = async (ctx: Ctx, userId: number) => !!(await ctx.fs.get(`${C.supportAgents}/${userId}`));
export async function getDeskAccess(ctx: Ctx, actor: { id: number; role: string }) {
  const isAdmin = actor.role === "admin";
  const isAgent = !isAdmin && (await isSupportAgent(ctx, actor.id));
  return { isAdmin, isAgent, isStaff: isAdmin || isAgent };
}
async function requireStaff(ctx: Ctx, actor: { id: number; role: string }) {
  const a = await getDeskAccess(ctx, actor);
  if (!a.isStaff) throw new HttpError(403, "This area is for the customer support team.");
  return a;
}
// The agent with the fewest unresolved complaints right now (null when the team is empty).
export async function pickAgent(ctx: Ctx): Promise<number | null> {
  const agents = await ctx.fs.query<{ userId: number }>(C.supportAgents, { limit: 100 });
  let best: { id: number; load: number } | null = null;
  for (const a of agents) {
    const load = (await ctx.fs.aggregate(C.supportTickets, { where: [["assignedTo", "==", a.data.userId], ["status", "in", OPEN]] }, [{ alias: "n", count: true }])).n;
    if (!best || load < best.load || (load === best.load && a.data.userId < best.id)) best = { id: a.data.userId, load };
  }
  return best?.id ?? null;
}

// A member sends a complaint or dispute. It goes to the representative with the lightest workload, or waits for an admin.
export async function createTicket(ctx: Ctx, actor: Actor, input: { kind: string; category: string; subject: string; message: string }) {
  const open = await ctx.fs.aggregate(C.supportTickets, { where: [["userId", "==", actor.id], ["status", "in", OPEN]] }, [{ alias: "n", count: true }]);
  if (open.n >= 5) throw new HttpError(429, "You already have several open requests. Please wait for a reply.");
  const agentId = await pickAgent(ctx);
  const id = await ctx.fs.transaction(async (tx) => {
    const tid = await nextNumericId(tx, "supportTickets");
    const now = new Date();
    tx.write({ type: "set", path: tPath(tid), mustNotExist: true, data: { id: tid, userId: actor.id, kind: input.kind, category: input.category, subject: input.subject, message: input.message, submissionId: null, status: "open", assignedTo: agentId, resolvedBy: null, resolvedAt: null, createdAt: now, updatedAt: now } satisfies Ticket });
    return tid;
  });
  const what = input.kind === "dispute" ? "dispute" : "complaint";
  if (agentId) await notify(ctx, agentId, { type: "support", title: `New ${what} assigned to you`, body: `${actor.displayName}: ${input.subject}`, link: "/support-desk" });
  else await notifyAdmins(ctx, { type: "support", title: `New ${what}`, body: `${actor.displayName}: ${input.subject}`, link: "/admin" });
  await notify(ctx, actor.id, { type: "support", title: `We received your ${what}`, body: `Reference #${id}. You can follow its status on the Support page.`, link: "/support" });
  return { id };
}

export async function myTickets(ctx: Ctx, actor: Actor) {
  const rows = (await ctx.fs.query<Ticket>(C.supportTickets, { where: [["userId", "==", actor.id]], limit: 200 })).map((d) => d.data).sort((a, b) => b.id - a.id).slice(0, 50);
  const users = await getUsers(ctx, rows.flatMap((t) => (t.assignedTo ? [t.assignedTo] : [])));
  return {
    items: rows.map((t) => {
      const a = t.assignedTo ? users.get(t.assignedTo) : undefined;
      return { id: t.id, kind: t.kind, category: t.category, subject: t.subject, message: t.message, status: t.status, createdAt: iso(t.createdAt), updatedAt: iso(t.updatedAt), assignedToName: a ? (a.role === "admin" && actor.role !== "admin" ? ADMIN_PUBLIC_NAME : a.displayName) : null };
    }),
  };
}

// The support desk. Representatives see their own complaints plus any nobody has taken yet; admins see everything.
export async function deskList(ctx: Ctx, actor: Actor, view: "unassigned" | "mine" | "open" | "resolved") {
  const access = await requireStaff(ctx, actor);
  const q = (where: [string, "==" | "in", unknown][]) => ctx.fs.query<Ticket>(C.supportTickets, { where, limit: 300 }).then((r) => r.map((d) => d.data));
  let rows: Ticket[];
  if (view === "resolved") rows = await q([["status", "==", "resolved"], ...(access.isAdmin ? [] : ([["assignedTo", "==", actor.id]] as [string, "==", unknown][]))]);
  else if (view === "unassigned") rows = await q([["status", "in", OPEN], ["assignedTo", "==", null]]);
  else if (view === "mine") rows = await q([["status", "in", OPEN], ["assignedTo", "==", actor.id]]);
  else if (access.isAdmin) rows = await q([["status", "in", OPEN]]);
  else rows = [...(await q([["status", "in", OPEN], ["assignedTo", "==", actor.id]])), ...(await q([["status", "in", OPEN], ["assignedTo", "==", null]]))];
  rows = rows.sort((a, b) => new Date(b.updatedAt).getTime() - new Date(a.updatedAt).getTime()).slice(0, 100);
  const users = await getUsers(ctx, rows.flatMap((t) => [t.userId, ...(t.assignedTo ? [t.assignedTo] : [])]));
  const [unassigned, mine, open] = await Promise.all([
    ctx.fs.aggregate(C.supportTickets, { where: [["status", "in", OPEN], ["assignedTo", "==", null]] }, [{ alias: "n", count: true }]),
    ctx.fs.aggregate(C.supportTickets, { where: [["status", "in", OPEN], ["assignedTo", "==", actor.id]] }, [{ alias: "n", count: true }]),
    access.isAdmin ? ctx.fs.aggregate(C.supportTickets, { where: [["status", "in", OPEN]] }, [{ alias: "n", count: true }]) : Promise.resolve({ n: 0 }),
  ]);
  const counts = { unassigned: unassigned.n, mine: mine.n, open: access.isAdmin ? open.n : mine.n + unassigned.n };
  return {
    items: rows.map((t) => ({ id: t.id, kind: t.kind, category: t.category, subject: t.subject, status: t.status, userName: users.get(t.userId)?.displayName ?? "Member", assignedToName: t.assignedTo ? users.get(t.assignedTo)?.displayName ?? null : null, createdAt: iso(t.createdAt), updatedAt: iso(t.updatedAt) })),
    counts, isAdmin: access.isAdmin,
  };
}

// One complaint with its whole conversation: visible to its owner, the representative handling it (any, while unassigned), and admins.
export async function ticketDetail(ctx: Ctx, actor: Actor, id: number) {
  const t = (await ctx.fs.get<Ticket>(tPath(id)))?.data;
  if (!t) throw new HttpError(404, "Request not found");
  const access = await getDeskAccess(ctx, actor);
  const isOwner = t.userId === actor.id;
  const canStaff = access.isAdmin || (access.isAgent && (t.assignedTo === actor.id || t.assignedTo === null));
  if (!isOwner && !canStaff) throw new HttpError(404, "Request not found");
  const msgs = (await ctx.fs.query<TicketMsg>(C.ticketMessages, { where: [["ticketId", "==", t.id]], limit: 300 })).map((d) => d.data).sort((a, b) => a.id - b.id);
  const ids = [t.userId, ...(t.assignedTo ? [t.assignedTo] : []), ...msgs.map((m) => m.authorId)];
  const [users, aliases] = await Promise.all([getUsers(ctx, ids), getAliases(ctx, ids)]);
  const name = (uid: number | null) => { const u = uid ? users.get(uid) : undefined; return u ? shownName(aliases, u, actor.role) : null; };
  return {
    id: t.id, kind: t.kind, category: t.category, subject: t.subject, status: t.status, createdAt: iso(t.createdAt), updatedAt: iso(t.updatedAt), userName: name(t.userId) ?? "Member", assignedToId: t.assignedTo, assignedToName: name(t.assignedTo),
    // the complaint itself is the first message
    messages: [{ id: 0, body: t.message, isStaff: false, authorName: name(t.userId) ?? "Member", createdAt: iso(t.createdAt) }, ...msgs.map((m) => ({ id: m.id, body: m.body, isStaff: m.isStaff, authorName: name(m.authorId) ?? "Member", createdAt: iso(m.createdAt) }))],
    isOwner, canStaff, isAdmin: access.isAdmin,
  };
}

export async function replyTicket(ctx: Ctx, actor: Actor, input: { ticketId: number; body: string }) {
  const t = (await ctx.fs.get<Ticket>(tPath(input.ticketId)))?.data;
  if (!t) throw new HttpError(404, "Request not found");
  const access = await getDeskAccess(ctx, actor);
  const isOwner = t.userId === actor.id;
  const staffAllowed = access.isAdmin || (access.isAgent && (t.assignedTo === actor.id || t.assignedTo === null));
  if (!isOwner && !staffAllowed) throw new HttpError(404, "Request not found");
  const asStaff = !isOwner && staffAllowed;
  const recent = await ctx.fs.aggregate(C.ticketMessages, { where: [["authorId", "==", actor.id], ["createdAt", ">", new Date(Date.now() - 60_000)]] }, [{ alias: "n", count: true }]);
  if (recent.n >= 10) throw new HttpError(429, "You're sending messages too quickly. Please wait a minute.");
  await ctx.fs.transaction(async (tx) => {
    const cur = (await tx.get<Ticket>(tPath(t.id)))!.data;
    const mid = await nextNumericId(tx, "ticketMessages");
    tx.write({ type: "set", path: `${C.ticketMessages}/${mid}`, mustNotExist: true, data: { id: mid, ticketId: t.id, authorId: actor.id, body: input.body, isStaff: asStaff, createdAt: new Date() } satisfies TicketMsg });
    // the first staff reply puts it "in progress" (and makes this agent the owner if nobody had it); a member writing back re-opens a resolved one
    if (asStaff) tx.write({ type: "update", path: tPath(t.id), data: { status: cur.status === "open" ? "in_progress" : cur.status, assignedTo: cur.assignedTo ?? (access.isAgent ? actor.id : null), updatedAt: new Date() } });
    else tx.write({ type: "update", path: tPath(t.id), data: { status: cur.status === "resolved" ? "open" : cur.status, resolvedAt: null, updatedAt: new Date() } });
    if (asStaff) tx.write(notificationWrite(t.userId, { type: "support_reply", title: `New reply on your complaint #${t.id}`, body: snippet(input.body), link: "/support" }));
    else if (cur.assignedTo) tx.write(notificationWrite(cur.assignedTo, { type: "support_reply", title: `${actor.displayName} replied on #${t.id}`, body: snippet(input.body), link: "/support-desk" }));
  });
  return { ok: true as const };
}

export async function setTicketStatus(ctx: Ctx, actor: Actor, input: { ticketId: number; status: "in_progress" | "resolved" }) {
  const access = await requireStaff(ctx, actor);
  const t = (await ctx.fs.get<Ticket>(tPath(input.ticketId)))?.data;
  if (!t || (!access.isAdmin && t.assignedTo !== null && t.assignedTo !== actor.id)) throw new HttpError(404, "Request not found");
  const resolved = input.status === "resolved";
  await ctx.fs.transaction(async (tx) => {
    tx.write({ type: "update", path: tPath(t.id), data: { status: input.status, assignedTo: t.assignedTo ?? (access.isAgent ? actor.id : null), resolvedBy: resolved ? actor.id : null, resolvedAt: resolved ? new Date() : null, updatedAt: new Date() } });
    if (resolved) {
      tx.write(auditWrite({ actorId: actor.id, action: t.kind === "dispute" ? "dispute.resolved" : "support.resolved", targetType: "ticket", targetId: t.id, detail: t.subject }));
      tx.write(notificationWrite(t.userId, { type: "support_resolved", title: `Your complaint #${t.id} was marked resolved`, body: "If it isn't fixed, reply on the Support page and it will be re-opened.", link: "/support" }));
    }
  });
  return { ok: true as const };
}

// A representative takes an unassigned complaint (only one can).
export async function claimTicket(ctx: Ctx, actor: Actor, ticketId: number) {
  const access = await requireStaff(ctx, actor);
  if (!access.isAgent) throw new HttpError(403, "Only customer service representatives can take a complaint.");
  await ctx.fs.transaction(async (tx) => {
    const t = await tx.get<Ticket>(tPath(ticketId));
    if (!t || t.data.assignedTo !== null) throw new HttpError(409, "Someone else already took this complaint.");
    tx.write({ type: "update", path: t.path, data: { assignedTo: actor.id, updatedAt: new Date() } });
  });
  return { ok: true as const };
}

// Admin moves a complaint to a different representative (or back to the unassigned pool).
export async function assignTicket(ctx: Ctx, actor: Actor, input: { ticketId: number; agentId: number | null }) {
  if (input.agentId !== null && !(await isSupportAgent(ctx, input.agentId))) throw new HttpError(400, "That person isn't on the support team.");
  const t = (await ctx.fs.get<Ticket>(tPath(input.ticketId)))?.data;
  if (!t) throw new HttpError(404, "Request not found");
  await ctx.fs.commit([
    { type: "update", path: tPath(t.id), data: { assignedTo: input.agentId, updatedAt: new Date() } },
    auditWrite({ actorId: actor.id, action: "support.reassigned", targetType: "ticket", targetId: t.id, detail: `to ${input.agentId ?? "nobody"}` }),
    ...(input.agentId ? [notificationWrite(input.agentId, { type: "support", title: "A complaint was assigned to you", body: t.subject, link: "/support-desk" })] : []),
  ]);
  return { ok: true as const };
}

// ---- payment complaints passed to Finance ----
type FCase = { id: number; openedBy: number; subject: string; status: string; memberEmail: string | null; withdrawalId: number | null; lastMessage: string; createdAt: Date; updatedAt: Date };
type FMsg = { id: number; caseId: number; senderId: number; body: string; createdAt: Date };
const fPath = (id: number) => `${C.financeCases}/${id}`;
const financeAccess = async (ctx: Ctx, actor: { id: number; role: string }) => { try { return await requireFinance(ctx, actor); } catch { return { isStaff: false, isAdmin: actor.role === "admin", role: null, canPay: false }; } };

export async function financeCaseCreate(ctx: Ctx, actor: Actor, input: { subject: string; body: string; memberEmail?: string; withdrawalId?: number }) {
  const fin = await financeAccess(ctx, actor);
  if (!fin.isStaff && !(await isSupportAgent(ctx, actor.id))) throw new HttpError(403, "Only customer service representatives can pass payment complaints to Finance.");
  const id = await ctx.fs.transaction(async (tx) => {
    const cid = await nextNumericId(tx, "financeCases");
    const mid = await nextNumericId(tx, "financeCaseMessages");
    const now = new Date();
    tx.write({ type: "set", path: fPath(cid), mustNotExist: true, data: { id: cid, openedBy: actor.id, subject: input.subject, status: "open", memberEmail: input.memberEmail ?? null, withdrawalId: input.withdrawalId ?? null, lastMessage: input.body.slice(0, 140), createdAt: now, updatedAt: now } satisfies FCase });
    tx.write({ type: "set", path: `${C.financeCaseMessages}/${mid}`, mustNotExist: true, data: { id: mid, caseId: cid, senderId: actor.id, body: input.body, createdAt: now } satisfies FMsg });
    return cid;
  });
  await notifyFinanceTeam(ctx, { type: "finance_case", title: "New payment complaint", body: input.subject, link: "/finance" }, actor.id);
  return { id };
}

export async function financeCasesList(ctx: Ctx, actor: Actor, input: { status?: "open" | "resolved" }) {
  const fin = await financeAccess(ctx, actor);
  if (!fin.isStaff && !(await isSupportAgent(ctx, actor.id))) throw new HttpError(403, "This area is for customer service and the Finance Department.");
  const where: [string, "==", unknown][] = [];
  if (input.status) where.push(["status", "==", input.status]);
  if (!fin.isStaff) where.push(["openedBy", "==", actor.id]);
  const rows = (await ctx.fs.query<FCase>(C.financeCases, { where, limit: 500 })).map((d) => d.data).sort((a, b) => new Date(b.updatedAt).getTime() - new Date(a.updatedAt).getTime()).slice(0, 200);
  const users = await getUsers(ctx, rows.map((r) => r.openedBy));
  return {
    isFinance: fin.isStaff,
    items: rows.map((r) => { const u = users.get(r.openedBy); return { id: r.id, subject: r.subject, status: r.status, openedByName: u ? publicName(u, "user") : "Member", memberEmail: r.memberEmail, withdrawalId: r.withdrawalId, updatedAt: iso(r.updatedAt), lastMessage: (r.lastMessage ?? "").slice(0, 140) }; }),
  };
}

export async function financeCaseDetail(ctx: Ctx, actor: Actor, id: number) {
  const c = (await ctx.fs.get<FCase>(fPath(id)))?.data;
  if (!c) throw new HttpError(404, "Case not found");
  const fin = await financeAccess(ctx, actor);
  if (!fin.isStaff && c.openedBy !== actor.id) throw new HttpError(404, "Case not found");
  const msgs = (await ctx.fs.query<FMsg>(C.financeCaseMessages, { where: [["caseId", "==", c.id]], limit: 300 })).map((d) => d.data).sort((a, b) => a.id - b.id);
  const ids = [c.openedBy, ...msgs.map((m) => m.senderId)];
  const users = await getUsers(ctx, ids);
  const team = new Set((await ctx.fs.query<{ userId: number }>("financeTeam", { limit: 100 })).map((t) => t.data.userId));
  const nm = (uid: number) => { const u = users.get(uid); return u ? publicName(u, "user") : "Member"; };
  return {
    id: c.id, subject: c.subject, status: c.status, memberEmail: c.memberEmail, withdrawalId: c.withdrawalId, openedByName: nm(c.openedBy), createdAt: iso(c.createdAt), isFinance: fin.isStaff,
    messages: msgs.map((m) => ({ id: m.id, body: m.body, authorName: nm(m.senderId), fromFinance: team.has(m.senderId) || users.get(m.senderId)?.role === "admin", mine: m.senderId === actor.id, createdAt: iso(m.createdAt) })),
  };
}

// Finance and the representative who opened the case write back and forth. A reply re-opens a resolved case.
export async function financeCaseReply(ctx: Ctx, actor: Actor, input: { caseId: number; body: string }) {
  const c = (await ctx.fs.get<FCase>(fPath(input.caseId)))?.data;
  if (!c) throw new HttpError(404, "Case not found");
  const fin = await financeAccess(ctx, actor);
  if (!fin.isStaff && c.openedBy !== actor.id) throw new HttpError(404, "Case not found");
  await ctx.fs.transaction(async (tx) => {
    const mid = await nextNumericId(tx, "financeCaseMessages");
    tx.write({ type: "set", path: `${C.financeCaseMessages}/${mid}`, mustNotExist: true, data: { id: mid, caseId: c.id, senderId: actor.id, body: input.body, createdAt: new Date() } satisfies FMsg });
    tx.write({ type: "update", path: fPath(c.id), data: { status: "open", lastMessage: input.body.slice(0, 140), updatedAt: new Date() } });
  });
  if (fin.isStaff && c.openedBy !== actor.id) await notify(ctx, c.openedBy, { type: "finance_case", title: "Finance replied to your complaint", body: c.subject, link: "/finance" });
  else await notifyFinanceTeam(ctx, { type: "finance_case", title: "A representative replied", body: c.subject, link: "/finance" }, actor.id);
  return { ok: true as const };
}

export async function financeCaseStatus(ctx: Ctx, actor: Actor, input: { caseId: number; status: "open" | "resolved" }) {
  await requireFinance(ctx, actor);
  const c = (await ctx.fs.get<FCase>(fPath(input.caseId)))?.data;
  if (!c) throw new HttpError(404, "Case not found");
  await ctx.fs.commit([{ type: "update", path: fPath(c.id), data: { status: input.status, updatedAt: new Date() } }]);
  if (input.status === "resolved" && c.openedBy !== actor.id) await notify(ctx, c.openedBy, { type: "finance_case", title: "Finance resolved your complaint", body: c.subject, link: "/finance" });
  return { ok: true as const };
}

// Every pending withdrawal request, oldest first, for the Finance Department to pay in bulk.
export async function financeQueue(ctx: Ctx, actor: Actor) {
  const access = await requireFinance(ctx, actor);
  const rows = (await ctx.fs.query<{ id: number; userId: number; amountKobo: number; feeKobo: number; bankName: string; bankCode?: string | null; accountNumber: string; accountName: string; method?: string | null; payoutUsdMicro?: string | number | null; createdAt: Date }>(C.withdrawals, { where: [["status", "==", "pending"]], orderBy: [["createdAt", "asc"]], limit: 2000 })).map((d) => d.data);
  const users = await getUsers(ctx, rows.map((r) => r.userId));
  // amountKobo is what must be PAID (the request minus the withdrawal fee); requestedKobo is what left the member's balance
  const items = rows.map((w) => ({
    id: w.id, amountKobo: w.amountKobo - w.feeKobo, feeKobo: w.feeKobo, bankName: w.bankName, accountNumber: w.accountNumber, accountName: w.accountName, method: w.method ?? "bank",
    userName: users.get(w.userId)?.displayName ?? "Member", userEmail: users.get(w.userId)?.email ?? "", createdAt: iso(w.createdAt),
    bankCode: w.bankCode && w.bankCode !== "manual" ? w.bankCode : null, requestedKobo: w.amountKobo, payoutUsd: w.payoutUsdMicro == null ? null : Number(w.payoutUsdMicro) / 1_000_000,
  }));
  return { role: access.role, isAdmin: access.isAdmin, canPay: access.canPay, items, totalKobo: items.reduce((s, i) => s + i.amountKobo, 0) };
}
