// Admin: gift vouchers, job disputes, chat reports, bulk invites, the Android key and the data backup.
import { MAX_ADMIN_BATCH, expiryFrom, makeCode, shownStatus, validVoucherAmount } from "../helpers/giftVouchers";
import { HttpError } from "../helpers/HttpError";
import { getUsers } from "./aliases";
import { auditWrite } from "./audit";
import { C } from "./collections";
import type { Ctx } from "./context";
import { checkPassword } from "./passwords";
import { nextNumericId } from "./counters";
import { randomInt } from "./crypto";
import { refundJob, releaseJob, type JobDoc } from "./jobs";
import { applyLedger } from "./money";
import { notify } from "./notify";
import { signedPrivateUrl } from "./storage";

type Actor = { id: number };
const iso = (d: Date) => new Date(d).toISOString();
const chunk = <T,>(a: T[], n: number) => Array.from({ length: Math.ceil(a.length / n) }, (_, i) => a.slice(i * n, i * n + n));
const audit = (ctx: Ctx, a: { actorId: number; action: string; targetType: string; targetId: number | string; detail: string }) => ctx.fs.commit([auditWrite(a)]);

// ---- vouchers ----
type VoucherDoc = { id: number; code: string; amountKobo: number; feeKobo: number; purchaserId: number | null; issuedByAdmin?: boolean; batchLabel?: string; message: string; status: string; createdAt: Date; expiresAt: Date; redeemedBy: number | null; redeemedAt: Date | null; cancelledAt: Date | null };

export async function adminVouchers(ctx: Ctx, input: { filter: "all" | "active" | "redeemed" | "cancelled" | "expired"; q: string }) {
  const now = new Date();
  const status = input.filter === "all" ? null : input.filter === "expired" ? "active" : input.filter;
  const searching = input.q.length > 0 || input.filter === "active" || input.filter === "expired";
  let rows = await ctx.fs.query<VoucherDoc>(C.giftVouchers, { where: status ? [["status", "==", status]] : [], orderBy: [["id", "desc"]], limit: searching ? 2000 : 300 });
  const users = await getUsers(ctx, rows.flatMap((r) => [r.data.purchaserId, r.data.redeemedBy]).filter((x): x is number => !!x));
  const email = (id: number | null) => (id ? users.get(id)?.email ?? null : null);
  if (input.filter === "active") rows = rows.filter((r) => r.data.expiresAt > now);
  if (input.filter === "expired") rows = rows.filter((r) => r.data.expiresAt <= now);
  if (input.q) {
    const q = input.q.toLowerCase();
    rows = rows.filter((r) => [r.data.code, email(r.data.purchaserId), email(r.data.redeemedBy), r.data.batchLabel].some((s) => (s ?? "").toLowerCase().includes(q)));
  }
  const live = [["status", "==", "active"], ["expiresAt", ">", now]] as [string, "==" | ">", unknown][];
  const [out, outCount, red] = await Promise.all([
    ctx.fs.aggregate(C.giftVouchers, { where: live }, [{ alias: "kobo", sumField: "amountKobo" }]),
    ctx.fs.aggregate(C.giftVouchers, { where: live }, [{ alias: "n", count: true }]),
    ctx.fs.aggregate(C.giftVouchers, { where: [["status", "==", "redeemed"]] }, [{ alias: "kobo", sumField: "amountKobo" }, { alias: "n", count: true }]),
  ]);
  return {
    items: rows.slice(0, 300).map(({ data: v }) => ({
      id: v.id, code: v.code, amountKobo: v.amountKobo,
      status: shownStatus({ status: v.status as never, expiresAt: v.expiresAt }),
      source: v.issuedByAdmin ? `Batch: ${v.batchLabel || "unnamed"}` : email(v.purchaserId) ?? "-",
      issuedByAdmin: !!v.issuedByAdmin, createdAt: iso(v.createdAt), expiresAt: iso(v.expiresAt),
      redeemedAt: v.redeemedAt ? iso(v.redeemedAt) : null, redeemedBy: email(v.redeemedBy),
    })),
    summary: { outstandingKobo: out.kobo, outstandingCount: outCount.n, redeemedKobo: red.kobo, redeemedCount: red.n },
  };
}

export async function createVoucherBatch(ctx: Ctx, actor: Actor, input: { count: number; amountKobo: number; label: string; validMonths: number; message: string }) {
  if (input.count > MAX_ADMIN_BATCH) throw new HttpError(400, `At most ${MAX_ADMIN_BATCH} vouchers at a time.`);
  if (!validVoucherAmount(input.amountKobo)) throw new HttpError(400, "Each voucher must be between ₦500 and ₦100,000.");
  const now = new Date();
  const expiresAt = expiryFrom(now, input.validMonths);
  const codes: string[] = [];
  for (const part of chunk(Array.from({ length: input.count }), 100)) {
    await ctx.fs.transaction(async (tx) => {
      for (let i = 0; i < part.length; i++) {
        const id = await nextNumericId(tx, "giftVouchers");
        // the code is the document ID; a clash (one in billions) is retried with a new code
        let code = "";
        for (let a = 0; a < 6; a++) {
          const c = makeCode((n) => randomInt(0, n));
          if (!codes.includes(c) && !(await tx.get(`${C.giftVouchers}/${c}`))) { code = c; break; }
        }
        if (!code) throw new HttpError(500, "Couldn't create the vouchers. Please try again.");
        tx.write({ type: "set", path: `${C.giftVouchers}/${code}`, mustNotExist: true, data: { id, code, amountKobo: input.amountKobo, feeKobo: 0, purchaserId: null, issuedByAdmin: true, batchLabel: input.label, message: input.message, recipientName: "", status: "active", createdAt: now, expiresAt, redeemedBy: null, redeemedAt: null, cancelledAt: null } });
        codes.push(code);
      }
    });
  }
  await audit(ctx, { actorId: actor.id, action: "vouchers_created", targetType: "voucher_batch", targetId: input.label, detail: `${input.count} x ${input.amountKobo / 100} NGN` });
  return { label: input.label, amountKobo: input.amountKobo, codes };
}

export async function adminCancelVoucher(ctx: Ctx, actor: Actor, id: number) {
  const found = (await ctx.fs.query<VoucherDoc>(C.giftVouchers, { where: [["id", "==", id]], limit: 1 }))[0];
  if (!found) throw new HttpError(404, "Voucher not found");
  const refunded = await ctx.fs.transaction(async (tx) => {
    const v = await tx.get<VoucherDoc>(found.path);
    if (!v) throw new HttpError(404, "Voucher not found");
    if (v.data.status === "redeemed") throw new HttpError(409, "This voucher has already been redeemed.");
    if (v.data.status === "cancelled") throw new HttpError(409, "This voucher was already cancelled.");
    // when Klassroot cancels a member's voucher the gifting fee goes back too (and no longer counts as income)
    tx.write({ type: "update", path: v.path, data: { status: "cancelled", cancelledAt: new Date(), feeKobo: 0 } });
    let back = 0;
    if (v.data.purchaserId !== null) {
      back = v.data.amountKobo + v.data.feeKobo;
      await applyLedger(tx, [{ userId: v.data.purchaserId, kind: "voucher_refund", amountKobo: back, note: `Gift voucher ${v.data.code.slice(0, 9)}… cancelled by Klassroot`.slice(0, 120) }]);
    }
    tx.write(auditWrite({ actorId: actor.id, action: "voucher_cancelled", targetType: "voucher", targetId: v.data.id, detail: `${v.data.code} refund ${back / 100} NGN` }));
    return back;
  });
  return { ok: true as const, refundedKobo: refunded };
}

// ---- jobs ----
export async function adminJobs(ctx: Ctx, filter: "disputed" | "active" | "all" = "disputed") {
  const where = filter === "disputed" ? [["status", "==", "disputed"]] : filter === "active" ? [["status", "in", ["assigned", "submitted", "disputed"]]] : [];
  const rows = await ctx.fs.query<JobDoc>(C.jobs, { where: where as never, orderBy: [["id", "desc"]], limit: 200 });
  const ids = rows.flatMap((r) => [r.data.posterId, r.data.workerId, r.data.disputeBy]).filter((x): x is number => !!x);
  const users = await getUsers(ctx, ids);
  const held = await ctx.fs.aggregate(C.jobs, { where: [["status", "in", ["assigned", "submitted", "disputed"]]] }, [{ alias: "kobo", sumField: "priceKobo" }]);
  const disputed = await ctx.fs.aggregate(C.jobs, { where: [["status", "==", "disputed"]] }, [{ alias: "n", count: true }]);
  const fees = await ctx.fs.aggregate(C.jobs, { where: [["status", "==", "paid"]] }, [{ alias: "kobo", sumField: "feeKobo" }]);
  return {
    jobs: rows.map(({ data: j }) => ({
      id: j.id, title: j.title, status: j.status, priceKobo: j.priceKobo, feeKobo: j.feeKobo,
      posterName: users.get(j.posterId)?.displayName ?? "Member", posterEmail: users.get(j.posterId)?.email ?? "",
      workerName: j.workerId ? users.get(j.workerId)?.displayName ?? null : null, workerEmail: j.workerId ? users.get(j.workerId)?.email ?? null : null,
      disputeReason: j.disputeReason, disputedBy: j.disputeBy ? users.get(j.disputeBy)?.displayName ?? null : null,
      submitNote: j.submitNote, hasFile: !!j.fileKey, createdAt: iso(j.createdAt),
    })),
    heldKobo: held.kobo, disputedCount: disputed.n, paidFeeKobo: fees.kobo,
  };
}

export async function resolveJobDispute(ctx: Ctx, actor: Actor, input: { jobId: number; decision: "release" | "refund"; note: string }) {
  const j = await ctx.fs.transaction(async (tx) => {
    const row = input.decision === "release" ? await releaseJob(tx, input.jobId, ["disputed"]) : await refundJob(tx, input.jobId, ["disputed"]);
    tx.write({ type: "update", path: `${C.jobs}/${input.jobId}`, data: { resolution: input.note } });
    tx.write(auditWrite({ actorId: actor.id, action: `job_dispute_${input.decision}`, targetType: "job", targetId: String(input.jobId), detail: input.note }));
    return row;
  });
  const word = input.decision === "release" ? "was paid to the worker" : "was returned to the poster";
  const body = `Klassroot decided on "${j.title}": the money ${word}. ${input.note}`.slice(0, 250);
  await notify(ctx, j.posterId, { type: "job", title: "Dispute decided", body, link: "/dashboard?tab=jobs" });
  if (j.workerId) await notify(ctx, j.workerId, { type: "job", title: "Dispute decided", body, link: "/dashboard?tab=jobs" });
  return { ok: true as const };
}

// ---- chat reports ----
type ReportDoc = { id: number; reporterId: number; kind: "message" | "group_message"; messageId: number; reason: string; status: string; createdAt: Date };
type MsgDoc = { senderId: number; body: string; photoKey: string | null; videoKey: string | null; deletedAt: Date | null };
const msgPath = (kind: string, id: number) => `${kind === "message" ? C.messages : C.groupMessages}/${id}`;

export async function chatReportList(ctx: Ctx) {
  const reports = await ctx.fs.query<ReportDoc>(C.chatReports, { where: [["status", "==", "open"]], orderBy: [["id", "desc"]], limit: 100 });
  const rows = [];
  for (const { data: r } of reports) {
    const m = (await ctx.fs.get<MsgDoc>(msgPath(r.kind, r.messageId)))?.data;
    const users = await getUsers(ctx, [r.reporterId, ...(m ? [m.senderId] : [])]);
    const count = await ctx.fs.aggregate(C.chatReports, { where: [["kind", "==", r.kind], ["messageId", "==", r.messageId]] }, [{ alias: "n", count: true }]);
    rows.push({
      id: r.id, kind: r.kind === "group_message" ? ("group_message" as const) : ("message" as const), messageId: r.messageId, reason: r.reason, createdAt: iso(r.createdAt),
      reporterName: users.get(r.reporterId)?.displayName ?? "Member", senderName: m ? users.get(m.senderId)?.displayName ?? "Unknown" : "Unknown",
      body: m?.body ?? "",
      photoUrl: m && !m.deletedAt && m.photoKey ? await signedPrivateUrl(ctx, m.photoKey, 3600) : null,
      videoUrl: m && !m.deletedAt && m.videoKey ? await signedPrivateUrl(ctx, m.videoKey, 3600) : null,
      deleted: !m || m.deletedAt !== null, reportCount: Math.max(1, count.n),
    });
  }
  return { reports: rows };
}

export async function decideChatReport(ctx: Ctx, actor: Actor, input: { reportId: number; action: "remove" | "dismiss" }) {
  const report = (await ctx.fs.query<ReportDoc>(C.chatReports, { where: [["id", "==", input.reportId]], limit: 1 }))[0];
  if (!report) throw new HttpError(404, "That report was not found");
  const r = report.data;
  const now = new Date();
  const ops = [];
  if (input.action === "remove") {
    const m = await ctx.fs.get<MsgDoc>(msgPath(r.kind, r.messageId));
    if (m && !m.data.deletedAt) ops.push({ type: "update" as const, path: m.path, data: { deletedAt: now, reactions: [] } });
    const open = await ctx.fs.query<ReportDoc>(C.chatReports, { where: [["kind", "==", r.kind], ["messageId", "==", r.messageId], ["status", "==", "open"]], limit: 200 });
    for (const o of open) ops.push({ type: "update" as const, path: o.path, data: { status: "removed", resolvedBy: actor.id, resolvedAt: now } });
  } else {
    ops.push({ type: "update" as const, path: report.path, data: { status: "dismissed", resolvedBy: actor.id, resolvedAt: now } });
  }
  ops.push(auditWrite({ actorId: actor.id, action: `chat.report_${input.action}`, targetType: r.kind, targetId: String(r.messageId), detail: r.reason || "" }));
  await ctx.fs.commit(ops);
  return { ok: true as const };
}

// ---- bulk invites ----
const EMAIL = /^[^\s@,;]+@[^\s@,;]+\.[^\s@,;]+$/;
export async function importInvites(ctx: Ctx, text: string) {
  const lines = text.split("\n").map((l) => l.trim()).filter(Boolean);
  if (lines.length > 2000) throw new HttpError(400, "Import at most 2000 people at a time");
  let invalid = 0;
  const wanted = new Map<string, string>();
  for (const line of lines) {
    const parts = line.split(/[,;\t]/).map((p) => p.trim()).filter(Boolean);
    const email = parts.find((p) => EMAIL.test(p))?.toLowerCase();
    if (!email) { invalid++; continue; }
    const name = parts.find((p) => p.toLowerCase() !== email) ?? email.split("@")[0];
    if (!wanted.has(email)) wanted.set(email, name.slice(0, 80));
  }
  const emails = [...wanted.keys()];
  const taken = new Set<string>();
  for (const part of chunk(emails, 30)) {
    const [users, invites] = await Promise.all([
      ctx.fs.query<{ emailLower: string }>(C.users, { where: [["emailLower", "in", part]], limit: 30 }),
      ctx.fs.query<{ email: string }>(C.invites, { where: [["email", "in", part]], limit: 30 }),
    ]);
    for (const u of users) taken.add(u.data.emailLower);
    for (const i of invites) taken.add(i.data.email.toLowerCase());
  }
  const fresh = emails.filter((e) => !taken.has(e));
  for (const part of chunk(fresh, 100)) {
    await ctx.fs.transaction(async (tx) => {
      for (const email of part) {
        const id = await nextNumericId(tx, "invites");
        const token = Array.from(crypto.getRandomValues(new Uint8Array(18)), (b) => b.toString(16).padStart(2, "0")).join("").slice(0, 24);
        tx.write({ type: "set", path: `${C.invites}/${id}`, data: { id, email, displayName: wanted.get(email)!, token, claimedUserId: null, claimedAt: null, createdAt: new Date() } });
      }
    });
  }
  return { created: fresh.length, skipped: emails.length - fresh.length, invalid };
}

// ---- the Android signing key (kept in Cloudflare secrets, shown only after the admin re-enters their password) ----
export async function androidKey(ctx: Ctx, actor: Actor, password: string) {
  const fails = await ctx.fs.aggregate(C.auditLog, { where: [["actorId", "==", actor.id], ["action", "==", "android_key_denied"], ["createdAt", ">", new Date(Date.now() - 15 * 60_000)]] }, [{ alias: "n", count: true }]);
  if (fails.n >= 5) throw new HttpError(429, "Too many wrong passwords. Please wait 15 minutes and try again.");
  const secret = await ctx.fs.get<{ passwordHash: string }>(`${C.userSecrets}/${actor.id}`);
  if (!secret || !(await checkPassword(ctx, (await ctx.fs.get<{ email: string }>(`${C.users}/${actor.id}`))?.data.email.trim().toLowerCase() ?? "", password, secret.data.passwordHash))) {
    await audit(ctx, { actorId: actor.id, action: "android_key_denied", targetType: "secret", targetId: 0, detail: "wrong password" });
    throw new HttpError(403, "That isn't your password.");
  }
  const keystore = ctx.env.ANDROID_KEYSTORE_B64, pw = ctx.env.ANDROID_KEY_PASSWORD;
  if (!keystore || !pw) throw new HttpError(404, "The signing key isn't stored yet.");
  await audit(ctx, { actorId: actor.id, action: "android_key_viewed", targetType: "secret", targetId: 0, detail: "Android signing key opened" });
  return { keystoreBase64: keystore, storePassword: pw, keyPassword: pw, alias: "klassroot", packageName: "com.klassroot.www.twa", fingerprint: "38:7D:C1:92:E3:B6:CA:CD:5A:CC:D6:F9:95:84:C1:47:C6:EC:B7:31:01:20:0A:D4:57:7E:30:42:5E:20:02:C8" };
}

// ---- backup ----
// Never exported: anything that could be used to log in as someone.
const BACKUP_MAX_PER_TABLE = 50_000;
const NO_BACKUP = new Set<string>([C.sessions, C.userSecrets, C.passwordResets, C.loginAttempts]);
// For a small database this works from the admin page. For a large one use firebase/migrate/export.sh or Firestore's own export,
// because a Worker has limited memory and time.
export async function backup(ctx: Ctx, actor: Actor) {
  const tables: Record<string, unknown[]> = {};
  const truncated: string[] = [];
  for (const name of Array.from(new Set(Object.values(C))).filter((n): n is string => typeof n === "string" && !NO_BACKUP.has(n))) {
    // read in pages of 1,000 so big tables are not cut off at the first page; stop at a safe size for one Worker
    const rows: unknown[] = [];
    let after: string | undefined;
    for (;;) {
      const docs = await ctx.fs.query(name, { limit: 1000, ...(after ? { startAfterPath: after } : {}) });
      for (const d of docs) rows.push({ _id: d.id, ...d.data });
      if (docs.length < 1000) break;
      if (rows.length >= BACKUP_MAX_PER_TABLE) { truncated.push(name); break; }
      after = docs[docs.length - 1].path;
    }
    if (rows.length) tables[name] = rows;
  }
  await audit(ctx, { actorId: actor.id, action: "database_backup_downloaded", targetType: "database", targetId: "all", detail: `${Object.keys(tables).length} collections${truncated.length ? `, cut off: ${truncated.join(", ")}` : ""}` });
  return { exportedAt: new Date().toISOString(), tables, truncated };
}
