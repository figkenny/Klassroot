// Admin: the money dashboard, owner earnings, deposit and payout lists, owner withdrawals, refund list.
import { HttpError } from "../helpers/HttpError";
import { formatNaira } from "../helpers/formatNaira";
import { getUsers, lagosStarts } from "./aliases";
import { auditWrite } from "./audit";
import type { UserDoc } from "./auth";
import { C } from "./collections";
import type { Ctx } from "./context";
import { nextNumericId } from "./counters";
import { walletView, type WalletDoc } from "./money";
import { isPaystackConfigured } from "./paystack";
import { settleWithdrawal } from "./withdrawals";

type Doc = Record<string, any>; // eslint-disable-line @typescript-eslint/no-explicit-any
const iso = (d: Date | null | undefined) => (d ? new Date(d).toISOString() : null);
const all = <T = Doc>(ctx: Ctx, coll: string, where: [string, "==" | "in" | ">", unknown][] = [], limit = 100000) => ctx.fs.query<T>(coll, { where, limit }).then((r) => r.map((d) => d.data));
const sum = (ctx: Ctx, coll: string, where: [string, "==" | "in", unknown][], field: string) => ctx.fs.aggregate(coll, { where }, [{ alias: "v", sumField: field }]).then((x) => x.v);

// ---- what Klassroot earns (worked out from the real payment records, read only) ----
// Sources not rebuilt here: offerwall margins and the old task fees (both services ended; their history stays in the old database).
export type IncomeRow = { source: string; label: string; fromName: string; fromId: number | null; toName: string | null; gross: number; share: number; at: Date | null; counted: boolean; note: string };
let incomeCache: { at: number; rows: IncomeRow[] } | null = null;

export async function incomeRows(ctx: Ctx, fresh = false): Promise<IncomeRow[]> {
  if (!fresh && incomeCache && Date.now() - incomeCache.at < 60_000) return incomeCache.rows;
  const [classEnr, courseEnr, quizzes, invites, tutors, vouchers, wds, cashouts, pqs, jobs, recruits] = await Promise.all([
    all(ctx, C.classEnrollments), all(ctx, C.courseEnrollments), all(ctx, C.quizCompetitions, [["stage", "==", "completed"]]), all(ctx, C.inviteCommissions, [["status", "==", "paid"]]),
    all(ctx, C.tutorApplications), all(ctx, C.giftVouchers), all(ctx, C.withdrawals, [["status", "==", "paid"]]), all(ctx, C.voucherCashouts), all(ctx, "pqSubscriptions"), all(ctx, C.jobs, [["status", "==", "paid"]]), all(ctx, C.recruitCommissions, [["status", "==", "paid"]]),
  ]);
  const classes = new Map((await all(ctx, C.classrooms)).map((c) => [c.id as number, c]));
  const courses = new Map((await all(ctx, C.courses)).map((c) => [c.id as number, c]));
  const ids = new Set<number>();
  const add = (...x: (number | null | undefined)[]) => x.forEach((v) => v != null && ids.add(v));
  for (const e of classEnr) add(e.studentId, classes.get(e.classroomId)?.tutorId);
  for (const e of courseEnr) add(e.studentId, courses.get(e.courseId)?.creatorId);
  for (const x of invites) add(x.inviteeId, x.inviterId);
  for (const x of tutors) add(x.userId);
  for (const x of vouchers) add(x.purchaserId);
  for (const x of [...wds, ...cashouts, ...pqs]) add(x.userId);
  for (const x of jobs) add(x.posterId, x.workerId);
  for (const x of recruits) add(x.tutorId, x.recruiterId);
  const users = await getUsers(ctx, [...ids]);
  const name = (id: number | null | undefined) => (id != null ? users.get(id)?.displayName ?? "Unknown" : "");
  const rows: IncomeRow[] = [];
  const push = (r: Omit<IncomeRow, "counted" | "note"> & Partial<Pick<IncomeRow, "counted" | "note">>) => rows.push({ counted: true, note: "", ...r });
  for (const e of classEnr) if (e.priceKobo > 0) { const c = classes.get(e.classroomId); push({ source: "class", label: c?.title ?? "Class", fromName: name(e.studentId), fromId: e.studentId, toName: name(c?.tutorId), gross: e.priceKobo, share: e.priceKobo - e.tutorKobo, at: e.createdAt }); }
  for (const e of courseEnr) if (e.priceKobo > 0) { const c = courses.get(e.courseId); push({ source: "course", label: c?.title ?? "Course", fromName: name(e.studentId), fromId: e.studentId, toName: name(c?.creatorId), gross: e.priceKobo, share: e.priceKobo - e.creatorKobo, at: e.createdAt, note: users.get(c?.creatorId)?.role === "admin" ? "Your own course: you keep the whole price" : "" }); }
  // exam and certificate fees: the amount the student actually paid is in their money history
  const feeLookups = courseEnr.filter((e) => e.examPaid || e.certificatePaid);
  const paid = new Map<number, Doc[]>();
  await Promise.all([...new Set(feeLookups.map((e) => e.studentId as number))].map(async (sid) => paid.set(sid, await all(ctx, C.ledger, [["userId", "==", sid], ["kind", "==", "course_payment"]], 500))));
  const findPaid = (sid: number, note: string) => paid.get(sid)?.filter((l) => l.note === note.slice(0, 120)).sort((a, b) => b.createdAt - a.createdAt)[0];
  for (const e of feeLookups) {
    const c = courses.get(e.courseId);
    for (const [flag, source, prefix, fallback, creator] of [[e.examPaid, "exam", "Exam fee: ", c?.examFeeKobo, e.examCreatorKobo], [e.certificatePaid, "certificate", "Certificate: ", c?.certificateFeeKobo, e.certCreatorKobo]] as const) {
      if (!flag) continue;
      const l = findPaid(e.studentId, prefix + (c?.title ?? ""));
      const gross = l ? -l.amountKobo : fallback ?? 0;
      push({ source, label: c?.title ?? "Course", fromName: name(e.studentId), fromId: e.studentId, toName: name(c?.creatorId), gross, share: gross - (creator ?? 0), at: l?.createdAt ?? null });
    }
  }
  for (const q of quizzes) if ((q.adminShareKobo ?? 0) > 0) push({ source: "quiz", label: q.title, fromName: "All participants", fromId: null, toName: "Prize winners", gross: q.totalCollectedKobo ?? 0, share: q.adminShareKobo, at: q.completedAt ?? null, note: q.sponsored ? `The 25 percent admin share of the sponsor fund (sponsor: ${q.sponsorName ?? ""})` : "The 40 percent admin share of the entry fees" });
  for (const x of invites) push({ source: "invite", label: x.title, fromName: name(x.inviteeId), fromId: x.inviteeId, toName: name(x.inviterId), gross: x.paidKobo, share: -x.commissionKobo, at: x.createdAt, note: "Invite commission paid to the member who invited them" });
  for (const x of tutors) if (x.feePaidAt && (x.feeKobo ?? 0) > 0) push({ source: "tutor_fee", label: "Tutor platform fee", fromName: name(x.userId), fromId: x.userId, toName: null, gross: x.feeKobo, share: x.feeKobo, at: x.feePaidAt, note: "One-time fee paid before a tutor can create courses and paid classes" });
  for (const x of vouchers) if ((x.feeKobo ?? 0) > 0) push({ source: "voucher_fee", label: "Gift voucher fee", fromName: name(x.purchaserId), fromId: x.purchaserId ?? null, toName: null, gross: x.amountKobo + x.feeKobo, share: x.feeKobo, at: x.createdAt, note: "Gifting fee charged on top of the voucher value" });
  for (const x of wds) if ((x.feeKobo ?? 0) > 0) push({ source: "withdrawal_fee", label: "Withdrawal fee", fromName: name(x.userId), fromId: x.userId, toName: null, gross: x.amountKobo, share: x.feeKobo, at: x.processedAt ?? null, note: "Fee kept from a withdrawal once it is paid" });
  for (const x of cashouts) push({ source: "cashout_fee", label: "Gift money cash-out fee", fromName: name(x.userId), fromId: x.userId, toName: null, gross: x.amountKobo, share: x.feeKobo, at: x.createdAt, note: "Share of gift voucher money given up to make the rest withdrawable" });
  for (const x of pqs) push({ source: "pq_subscription", label: `Past Questions ${x.months}-month plan`, fromName: name(x.userId), fromId: x.userId, toName: null, gross: x.priceKobo, share: x.priceKobo, at: x.createdAt, note: "Past Questions and Mock Exams subscription" });
  for (const x of jobs) if ((x.feeKobo ?? 0) > 0 && x.workerId != null) push({ source: "job", label: x.title, fromName: name(x.posterId), fromId: x.posterId, toName: name(x.workerId), gross: x.priceKobo, share: x.feeKobo, at: x.paidAt ?? null, note: "Service fee kept from a paid job" });
  for (const x of recruits) push({ source: "tutor_recruit", label: x.title, fromName: name(x.tutorId), fromId: x.tutorId, toName: name(x.recruiterId), gross: x.earnedKobo, share: x.source === "fee" ? -x.commissionKobo : 0, at: x.createdAt, note: x.source === "fee" ? "Commission paid to the member who invited this tutor. It comes out of your fee, not the tutor's." : "Commission paid to the member who invited this tutor. It is taken from the tutor's earning, so your income is not reduced." });
  incomeCache = { at: Date.now(), rows };
  return rows;
}
export const getFreshIncomeKobo = async (ctx: Ctx) => (await incomeRows(ctx, true)).filter((r) => r.counted).reduce((a, r) => a + r.share, 0);
const totalIncome = async (ctx: Ctx) => (await incomeRows(ctx)).filter((r) => r.counted).reduce((a, r) => a + r.share, 0);

const EARN_PAGE = 50;
const pct = (share: number, gross: number) => (gross > 0 ? Math.round((share * 1000) / gross) / 10 : 0);
const lagosMs = (day: string, plusDays = 0) => new Date(`${day}T00:00:00+01:00`).getTime() + plusDays * 86_400_000;
export async function earnings(ctx: Ctx, input: { source: string; from?: string; to?: string; q: string; page: number }) {
  const rows = await incomeRows(ctx);
  const needle = input.q.toLowerCase();
  const inRange = rows.filter((r) => (!input.from || (r.at && r.at.getTime() >= lagosMs(input.from))) && (!input.to || (r.at && r.at.getTime() < lagosMs(input.to, 1))) && (!needle || [r.label, r.fromName, r.toName ?? ""].some((s) => s.toLowerCase().includes(needle))));
  const shown = inRange.filter((r) => input.source === "all" || r.source === input.source).sort((a, b) => (b.at?.getTime() ?? -1) - (a.at?.getTime() ?? -1) || a.label.localeCompare(b.label));
  const by = new Map<string, { count: number; gross: number; share: number }>();
  for (const r of inRange.filter((x) => x.counted)) { const b = by.get(r.source) ?? { count: 0, gross: 0, share: 0 }; b.count++; b.gross += r.gross; b.share += r.share; by.set(r.source, b); }
  const st = lagosStarts();
  const counted = rows.filter((r) => r.counted);
  const since = (d: Date) => counted.filter((r) => r.at && r.at >= d).reduce((a, r) => a + r.share, 0);
  const skipped = inRange.filter((r) => !r.counted);
  return {
    items: shown.slice((input.page - 1) * EARN_PAGE, input.page * EARN_PAGE).map((r) => ({ source: r.source, label: r.label, fromName: r.fromName, fromId: r.fromId, toName: r.toName, grossKobo: r.gross, shareKobo: r.share, percent: pct(r.share, r.gross), at: iso(r.at), counted: r.counted, note: r.note })),
    total: shown.length, page: input.page, pageSize: EARN_PAGE,
    summary: { todayKobo: since(st.today), monthKobo: since(st.month), allKobo: counted.reduce((a, r) => a + r.share, 0) },
    bySource: [...by].map(([source, b]) => ({ source, count: b.count, grossKobo: b.gross, shareKobo: b.share, percent: pct(b.share, b.gross) })),
    notCounted: { count: skipped.length, shareKobo: skipped.reduce((a, r) => a + r.share, 0) },
  };
}

// ---- owner withdrawals: part of Klassroot's own earnings set aside for the admin's bank account ----
type OwnerWd = { id: number; adminId: number; amountKobo: number; bankName: string; accountNumber: string; accountName: string; status: "pending" | "paid" | "cancelled"; createdAt: Date; processedAt: Date | null };
const ownerSetAside = async (ctx: Ctx) => (await all<OwnerWd>(ctx, "ownerWithdrawals", [["status", "in", ["pending", "paid"]]])).reduce((a, w) => a + w.amountKobo, 0);
export async function ownerWithdrawals(ctx: Ctx) {
  const [earned, used, items] = await Promise.all([getFreshIncomeKobo(ctx), ownerSetAside(ctx), ctx.fs.query<OwnerWd>("ownerWithdrawals", { orderBy: [["createdAt", "desc"]], limit: 50 })]);
  return { earnedKobo: earned, setAsideKobo: used, availableKobo: Math.max(0, earned - used), items: items.map(({ data: w }) => ({ id: w.id, amountKobo: w.amountKobo, bankName: w.bankName, accountNumber: w.accountNumber, accountName: w.accountName, status: w.status, createdAt: w.createdAt, processedAt: w.processedAt })) };
}
export async function ownerWithdraw(ctx: Ctx, actor: { id: number }, input: { amountKobo: number; bankName: string; accountNumber: string; accountName: string }) {
  const earned = await getFreshIncomeKobo(ctx); // worked out fresh before any money is set aside
  const id = await ctx.fs.transaction(async (tx) => {
    // reading the open withdrawals inside the transaction makes two requests take turns, so they can't spend the same earnings
    const used = (await tx.query<OwnerWd>("ownerWithdrawals", { where: [["status", "in", ["pending", "paid"]]], limit: 5000 })).reduce((a, d) => a + d.data.amountKobo, 0);
    const available = Math.max(0, earned - used);
    if (input.amountKobo > available) throw new HttpError(400, `You can withdraw up to ${formatNaira(available)} of your earnings right now.`);
    const n = await nextNumericId(tx, "ownerWithdrawals");
    tx.write({ type: "set", path: `ownerWithdrawals/${n}`, mustNotExist: true, data: { id: n, adminId: actor.id, ...input, status: "pending", createdAt: new Date(), processedAt: null } satisfies OwnerWd });
    tx.write(auditWrite({ actorId: actor.id, action: "owner_withdrawal_requested", targetType: "owner_withdrawal", targetId: n, detail: formatNaira(input.amountKobo) }));
    return n;
  });
  return { id };
}
export async function ownerWithdrawStatus(ctx: Ctx, actor: { id: number }, input: { id: number; action: "paid" | "cancel" }) {
  await ctx.fs.transaction(async (tx) => {
    const w = await tx.get<OwnerWd>(`ownerWithdrawals/${input.id}`);
    if (!w || w.data.status !== "pending") throw new HttpError(404, "That withdrawal is no longer waiting.");
    tx.write({ type: "update", path: w.path, data: { status: input.action === "paid" ? "paid" : "cancelled", processedAt: new Date() } });
    tx.write(auditWrite({ actorId: actor.id, action: input.action === "paid" ? "owner_withdrawal_paid" : "owner_withdrawal_cancelled", targetType: "owner_withdrawal", targetId: input.id, detail: "" }));
  });
  return { ok: true as const };
}

// ---- the admin dashboard ----
let withdrawableCache: { at: number; total: number } | null = null;
async function withdrawableTotal(ctx: Ctx) {
  if (withdrawableCache && Date.now() - withdrawableCache.at < 30_000) return withdrawableCache.total;
  const admins = new Set((await ctx.fs.query<UserDoc>(C.users, { where: [["role", "==", "admin"]], limit: 100 })).map((d) => d.data.id));
  const wallets = await all<WalletDoc>(ctx, C.wallets);
  const total = wallets.filter((w) => !admins.has(w.userId)).reduce((a, w) => a + walletView(w).withdrawableKobo, 0);
  withdrawableCache = { at: Date.now(), total };
  return total;
}
export async function adminOverview(ctx: Ctx) {
  const setting = (k: string) => ctx.fs.get<{ value: string }>(`${C.appSettings}/${k}`).then((d) => d?.data.value);
  const count = (where: [string, "==", unknown][]) => ctx.fs.aggregate(C.users, { where }, [{ alias: "n", count: true }]).then((x) => x.n);
  const [workers, employers, paidOut, instructions, referral, deposited, withdrawable, earned, setAside, pendingWds, invites] = await Promise.all([
    count([["accountType", "==", "worker"], ["role", "==", "user"]]), count([["accountType", "==", "employer"], ["role", "==", "user"]]),
    sum(ctx, C.withdrawals, [["status", "==", "paid"]], "amountKobo"), setting("payment_instructions"), setting("referral_reward_kobo"),
    sum(ctx, C.deposits, [["status", "==", "confirmed"]], "amountKobo"), withdrawableTotal(ctx), totalIncome(ctx), ownerSetAside(ctx),
    ctx.fs.query<Doc>(C.withdrawals, { where: [["status", "==", "pending"]], orderBy: [["createdAt", "asc"]], limit: 200 }),
    ctx.fs.query<Doc>("invites", { orderBy: [["createdAt", "desc"]], limit: 500 }),
  ]);
  const wUsers = await getUsers(ctx, pendingWds.map((w) => w.data.userId));
  return {
    stats: { workers, employers, ownerFeeKobo: earned, paidOutKobo: paidOut, depositedKobo: deposited, withdrawableKobo: withdrawable, ownerAvailableKobo: Math.max(0, earned - setAside) },
    paymentInstructions: instructions ?? "",
    payments: { paystackConnected: isPaystackConfigured(ctx) },
    referralRewardKobo: Math.max(0, parseInt(referral ?? "0", 10) || 0),
    deposits: [] as { id: number; amountKobo: number; reference: string; userName: string; userEmail: string; createdAt: Date }[], // manual bank-transfer deposits are no longer offered
    // amountKobo is what must be PAID (the request minus the withdrawal fee)
    withdrawals: pendingWds.map(({ data: w }) => ({ id: w.id as number, amountKobo: w.amountKobo - (w.feeKobo ?? 0), requestedKobo: w.amountKobo as number, feeKobo: (w.feeKobo ?? 0) as number, bankName: w.bankName as string, accountNumber: w.accountNumber as string, accountName: w.accountName as string, method: (w.method ?? "bank") as string, payoutUsd: w.payoutUsdMicro == null ? null : Number(w.payoutUsdMicro) / 1_000_000, userName: wUsers.get(w.userId)?.displayName ?? "", userEmail: wUsers.get(w.userId)?.email ?? "", createdAt: w.createdAt as Date })),
    invites: invites.map(({ data: i }) => ({ id: i.id as number, email: i.email as string, displayName: i.displayName as string, token: i.token as string, claimed: i.claimedUserId != null, createdAt: i.createdAt as Date })),
    offers: [] as never[], // the old task offers were retired
  };
}

// ---- deposit and payout lists ----
const DEP_PAGE = 25;
export async function depositList(ctx: Ctx, input: { status: "confirmed" | "pending" | "rejected" | "all"; q: string; page: number }) {
  const docs = await all<Doc>(ctx, C.deposits, input.status === "all" ? [] : [["status", "==", input.status]], 20000);
  const users = await getUsers(ctx, docs.map((d) => d.userId));
  const needle = input.q.toLowerCase();
  const hit = docs.filter((d) => !needle || [users.get(d.userId)?.displayName ?? "", users.get(d.userId)?.email ?? "", d.reference].some((s) => s.toLowerCase().includes(needle)))
    .sort((a, b) => (b.processedAt ?? b.createdAt).getTime() - (a.processedAt ?? a.createdAt).getTime() || (b.id ?? 0) - (a.id ?? 0));
  return {
    items: hit.slice((input.page - 1) * DEP_PAGE, input.page * DEP_PAGE).map((d) => ({ id: (d.id ?? 0) as number, userId: d.userId as number, userName: users.get(d.userId)?.displayName ?? "", userEmail: users.get(d.userId)?.email ?? "", amountKobo: d.amountKobo as number, status: d.status as "confirmed" | "pending" | "rejected", method: (d.provider ?? "manual") as string, reference: d.reference as string, createdAt: d.createdAt as Date, processedAt: (d.processedAt ?? null) as Date | null })),
    total: hit.length, page: input.page, pageSize: DEP_PAGE, sumKobo: hit.reduce((a, d) => a + d.amountKobo, 0),
  };
}
// Manual (bank transfer) deposits are not offered any more; online ones are confirmed by the payment provider.
export async function decideDeposit(ctx: Ctx, actor: { id: number }, input: { id: number; approve: boolean }) {
  const found = (await ctx.fs.query<Doc>(C.deposits, { where: [["id", "==", input.id]], limit: 1 }))[0];
  if (!found) throw new HttpError(404, "Deposit not found");
  if (found.data.status !== "pending") throw new HttpError(409, "Already processed");
  if (found.data.provider) throw new HttpError(400, "Online payments are confirmed automatically by the payment provider.");
  throw new HttpError(400, "Manual deposits are not used any more.");
}
export async function decideWithdrawal(ctx: Ctx, actor: { id: number }, input: { id: number; approve: boolean }) {
  const w = await ctx.fs.get(`${C.withdrawals}/${input.id}`);
  if (!w) throw new HttpError(404, "Withdrawal not found");
  if (!(await settleWithdrawal(ctx, actor.id, input.id, input.approve))) throw new HttpError(409, "Already processed");
  return { ok: true as const };
}
const PAY_PAGE = 25;
export async function payoutList(ctx: Ctx, input: { q?: string; page?: number }) {
  const docs = await all<Doc>(ctx, C.withdrawals, [["status", "==", "paid"]], 20000);
  const users = await getUsers(ctx, docs.map((d) => d.userId));
  const needle = (input.q ?? "").replace(/[%_\\]/g, "").toLowerCase();
  const hit = docs.filter((d) => !needle || [users.get(d.userId)?.email ?? "", users.get(d.userId)?.displayName ?? "", d.accountName ?? "", d.accountNumber ?? ""].some((s) => s.toLowerCase().includes(needle))).sort((a, b) => b.id - a.id);
  const page = input.page ?? 0;
  return {
    payouts: hit.slice(page * PAY_PAGE, page * PAY_PAGE + PAY_PAGE).map((r) => ({ id: r.id as number, userId: r.userId as number, userName: users.get(r.userId)?.displayName ?? "", userEmail: users.get(r.userId)?.email ?? "", amountKobo: r.amountKobo - (r.feeKobo ?? 0), feeKobo: (r.feeKobo ?? 0) as number, requestedKobo: r.amountKobo as number, method: (r.method ?? "bank") as string, bankName: r.bankName as string, accountNumber: r.accountNumber as string, accountName: r.accountName as string, payoutUsdMicro: r.payoutUsdMicro == null ? null : Number(r.payoutUsdMicro), requestedAt: iso(r.createdAt)!, paidAt: iso(r.processedAt) })),
    hasMore: hit.length > page * PAY_PAGE + PAY_PAGE, totalKobo: hit.reduce((a, d) => a + d.amountKobo, 0), count: hit.length,
  };
}

// ---- refund requests (newest pending first) ----
export async function refundList(ctx: Ctx) {
  const rows = await all<Doc>(ctx, C.refundRequests, [], 5000);
  const users = await getUsers(ctx, rows.map((r) => r.studentId));
  const items = rows.sort((a, b) => (a.status === b.status ? b.id - a.id : a.status < b.status ? 1 : -1)).slice(0, 100)
    .map((r) => ({ id: r.id as number, kind: r.kind as string, title: r.title as string, studentName: users.get(r.studentId)?.displayName ?? "", amountKobo: r.amountKobo as number, reason: r.reason as string, status: r.status as string, adminNote: (r.adminNote ?? null) as string | null, createdAt: iso(r.createdAt)! }));
  return { items };
}
