import assert from "node:assert/strict";
import { hash } from "bcryptjs";
import { makeCtx } from "../context";
import { adminCancelVoucher, adminJobs, adminVouchers, androidKey, backup, chatReportList, createVoucherBatch, decideChatReport, importInvites, resolveJobDispute } from "../adminOps";
import { postLedger, readWallet } from "../money";
import { makeFakeFirebase } from "./fakeFirestore";

let passed = 0;
const test = async (name: string, fn: () => Promise<void>) => { await fn(); passed++; console.log(`  ok  ${name}`); };
const run = async () => {
  const fb = await makeFakeFirebase();
  const ctx = makeCtx({ ...fb.env, JWT_SECRET: "s".repeat(32), ANDROID_KEYSTORE_B64: "KEYSTORE", ANDROID_KEY_PASSWORD: "pw" }, fb.fetchImpl);
  const u = (id: number, name: string, extra: Record<string, unknown> = {}) => fb.seed(`users/${id}`, { id, email: `${name}@x.com`, emailLower: `${name}@x.com`, displayName: name, avatarUrl: null, role: "user", accountType: "worker", suspendedUntil: null, removedAt: null, ...extra });
  u(1, "ada"); u(2, "bola"); u(3, "boss", { role: "admin" }); u(4, "chi");
  fb.seed("userSecrets/3", { passwordHash: await hash("adminpass", 4) });
  const admin = { id: 3 };
  const bal = async (id: number) => (await readWallet(ctx.fs, id)).balanceKobo;
  console.log("admin ops");

  await test("vouchers: admin batches, search, filters, summary and cancelling", async () => {
    const made = await createVoucherBatch(ctx, admin, { count: 3, amountKobo: 100_000, label: "Greenfield School", validMonths: 6, message: "" });
    assert.equal(made.codes.length, 3); assert.equal(new Set(made.codes).size, 3);
    await assert.rejects(createVoucherBatch(ctx, admin, { count: 1, amountKobo: 100, label: "x", validMonths: 1, message: "" }), /between/);
    // a member-bought voucher (amount 50,000 + fee 5,000, paid from the wallet) and one already redeemed
    await postLedger(ctx.fs, [{ userId: 1, kind: "deposit", amountKobo: 55_000 }, { userId: 1, kind: "voucher_purchase", amountKobo: -55_000 }]);
    fb.seed("giftVouchers/BOUGHT-AAA", { id: 10, code: "BOUGHT-AAA", amountKobo: 50_000, feeKobo: 5_000, purchaserId: 1, message: "", recipientName: "", status: "active", issuedByAdmin: false, createdAt: new Date(), expiresAt: new Date(Date.now() + 86400_000), redeemedBy: null, redeemedAt: null, cancelledAt: null });
    fb.seed("giftVouchers/USED-BBB", { id: 11, code: "USED-BBB", amountKobo: 70_000, feeKobo: 0, purchaserId: null, issuedByAdmin: true, batchLabel: "Promo", message: "", status: "redeemed", createdAt: new Date(), expiresAt: new Date(Date.now() + 86400_000), redeemedBy: 2, redeemedAt: new Date(), cancelledAt: null });
    fb.seed("giftVouchers/OLD-CCC", { id: 12, code: "OLD-CCC", amountKobo: 20_000, feeKobo: 0, purchaserId: null, issuedByAdmin: true, batchLabel: "Old", message: "", status: "active", createdAt: new Date(), expiresAt: new Date(Date.now() - 86400_000), redeemedBy: null, redeemedAt: null, cancelledAt: null });
    const all = await adminVouchers(ctx, { filter: "all", q: "" });
    assert.equal(all.items.length, 6); assert.equal(all.items[0].id > all.items[5].id, true);
    assert.equal(all.summary.outstandingCount, 4); assert.equal(all.summary.outstandingKobo, 300_000 + 50_000);
    assert.equal(all.summary.redeemedKobo, 70_000);
    assert.equal(all.items.find((v) => v.code === "USED-BBB")!.redeemedBy, "bola@x.com");
    assert.equal(all.items.find((v) => v.code === "BOUGHT-AAA")!.source, "ada@x.com");
    assert.equal((await adminVouchers(ctx, { filter: "expired", q: "" })).items.map((v) => v.code)[0], "OLD-CCC");
    assert.equal((await adminVouchers(ctx, { filter: "active", q: "" })).items.length, 4);
    assert.equal((await adminVouchers(ctx, { filter: "all", q: "greenfield" })).items.length, 3);
    assert.equal((await adminVouchers(ctx, { filter: "all", q: "ada@" })).items.length, 1);
    // cancel: the member gets the voucher AND the fee back; admin vouchers just stop working
    assert.deepEqual(await adminCancelVoucher(ctx, admin, 10), { ok: true, refundedKobo: 55_000 });
    assert.equal(await bal(1), 55_000);
    assert.equal(fb.read("giftVouchers/BOUGHT-AAA")!.status, "cancelled");
    await assert.rejects(adminCancelVoucher(ctx, admin, 10), /already cancelled/);
    await assert.rejects(adminCancelVoucher(ctx, admin, 11), /already been redeemed/);
    assert.equal((await adminCancelVoucher(ctx, admin, all.items.find((v) => v.source.startsWith("Batch: Greenfield"))!.id)).refundedKobo, 0);
    await assert.rejects(adminCancelVoucher(ctx, admin, 999), /not found/);
  });

  await test("job disputes: release pays the worker, refund returns the poster's money, only once", async () => {
    const job = (id: number, extra: Record<string, unknown>) => fb.seed(`jobs/${id}`, { id, title: `Job ${id}`, posterId: 4, workerId: 1, priceKobo: 200_000, feeKobo: 20_000, workerKobo: 180_000, status: "disputed", disputeBy: 4, disputeReason: "Not as agreed", submitNote: "done", fileKey: "f", createdAt: new Date(), ...extra });
    job(1, {}); job(2, {}); job(3, { status: "assigned", disputeBy: null, disputeReason: null });
    const list = await adminJobs(ctx, "disputed");
    assert.deepEqual(list.jobs.map((j) => j.id), [2, 1]);
    assert.equal(list.jobs[0].posterEmail, "chi@x.com"); assert.equal(list.jobs[0].disputedBy, "chi"); assert.equal(list.jobs[0].hasFile, true);
    assert.equal(list.heldKobo, 600_000); assert.equal(list.disputedCount, 2);
    assert.equal((await adminJobs(ctx, "all")).jobs.length, 3);
    const before = await bal(1);
    await resolveJobDispute(ctx, admin, { jobId: 1, decision: "release", note: "Work was delivered" });
    assert.equal(await bal(1), before + 180_000);
    assert.equal(fb.read("jobs/1")!.status, "paid"); assert.equal(fb.read("jobs/1")!.resolution, "Work was delivered");
    await resolveJobDispute(ctx, admin, { jobId: 2, decision: "refund", note: "Not delivered" });
    assert.equal(await bal(4), 200_000);
    await assert.rejects(resolveJobDispute(ctx, admin, { jobId: 1, decision: "refund", note: "Again please" }), /can't be refunded/);
    await assert.rejects(resolveJobDispute(ctx, admin, { jobId: 3, decision: "release", note: "Not disputed" }), /can't be paid out/);
    assert.equal((await adminJobs(ctx, "disputed")).disputedCount, 0);
    assert.equal((await adminJobs(ctx, "disputed")).paidFeeKobo, 20_000);
    assert.ok([...fb.docs.keys()].some((k) => /^users\/[14]\/notifications\//.test(k)));
  });

  await test("chat reports: list open ones with a count, remove closes them all, dismiss closes one", async () => {
    fb.seed("messages/7", { id: 7, senderId: 2, recipientId: 1, body: "bad words", photoKey: "p.jpg", videoKey: null, reactions: [{ userId: 1, emoji: "👍", at: new Date() }], createdAt: new Date(), deletedAt: null });
    fb.seed("groupMessages/9", { id: 9, groupId: 1, senderId: 2, body: "spam", photoKey: null, videoKey: null, reactions: [], createdAt: new Date(), deletedAt: null });
    const rep = (id: number, by: number, kind: string, messageId: number) => fb.seed(`chatReports/${by}_${kind}_${messageId}`, { id, reporterId: by, kind, messageId, reason: "abuse", status: "open", createdAt: new Date(), resolvedAt: null, resolvedBy: null });
    rep(1, 1, "message", 7); rep(2, 4, "message", 7); rep(3, 1, "group_message", 9);
    const list = await chatReportList(ctx);
    assert.deepEqual(list.reports.map((r) => r.id), [3, 2, 1]);
    const first = list.reports.find((r) => r.id === 1)!;
    assert.equal(first.reportCount, 2); assert.equal(first.senderName, "bola"); assert.equal(first.reporterName, "ada");
    assert.match(first.photoUrl!, /files\/get/); assert.equal(first.deleted, false);
    await decideChatReport(ctx, admin, { reportId: 1, action: "remove" });
    assert.ok(fb.read("messages/7")!.deletedAt); assert.deepEqual(fb.read("messages/7")!.reactions, []);
    assert.equal(fb.read("chatReports/4_message_7")!.status, "removed");
    await decideChatReport(ctx, admin, { reportId: 3, action: "dismiss" });
    assert.equal(fb.read("groupMessages/9")!.deletedAt, null); assert.equal(fb.read("chatReports/1_group_message_9")!.status, "dismissed");
    assert.equal((await chatReportList(ctx)).reports.length, 0);
    await assert.rejects(decideChatReport(ctx, admin, { reportId: 99, action: "dismiss" }), /not found/);
  });

  await test("bulk invites: parses names and emails, skips members and earlier invites, counts bad lines", async () => {
    const r1 = await importInvites(ctx, "Ngozi Eze, ngozi@x.com\nada@x.com\nnot an email\nTunde;tunde@x.com\nNGOZI@x.com\n\n");
    assert.deepEqual(r1, { created: 2, skipped: 1, invalid: 1 }); // ada is already a member; the second ngozi line is a repeat
    const again = await importInvites(ctx, "ngozi@x.com\nnew@x.com");
    assert.deepEqual(again, { created: 1, skipped: 1, invalid: 0 });
    const inv = [...fb.docs.keys()].filter((k) => k.startsWith("invites/")).map((k) => fb.read(k)!);
    assert.equal(inv.length, 3);
    assert.equal(inv.find((i) => i.email === "ngozi@x.com")!.displayName, "Ngozi Eze");
    assert.equal(inv.find((i) => i.email === "tunde@x.com")!.displayName, "Tunde");
    assert.equal(new Set(inv.map((i) => i.token)).size, 3); assert.equal(String(inv[0].token).length, 24);
    await assert.rejects(importInvites(ctx, Array.from({ length: 2001 }, (_, i) => `a${i}@x.com`).join("\n")), /at most 2000/);
  });

  await test("android key: needs the admin's own password, locks after 5 wrong tries, every try is logged", async () => {
    const audits = (action: string) => [...fb.docs.keys()].filter((k) => k.startsWith("auditLog/")).map((k) => fb.read(k)!).filter((a) => a.action === action).length;
    const k = await androidKey(ctx, admin, "adminpass");
    assert.equal(k.keystoreBase64, "KEYSTORE"); assert.equal(k.storePassword, "pw"); assert.equal(audits("android_key_viewed"), 1);
    for (let i = 0; i < 5; i++) await assert.rejects(androidKey(ctx, admin, "wrong"), /isn't your password/);
    assert.equal(audits("android_key_denied"), 5);
    await assert.rejects(androidKey(ctx, admin, "adminpass"), /Too many wrong passwords/);
    const bare = makeCtx({ ...fb.env, JWT_SECRET: "s".repeat(32) }, fb.fetchImpl);
    await assert.rejects(androidKey(bare, { id: 3 }, "adminpass"), /Too many|isn't stored/);
  });

  await test("backup: has the data but never passwords, sessions or reset codes", async () => {
    fb.seed("sessions/s1", { id: "s1", userId: 1 });
    const b = await backup(ctx, admin);
    assert.ok(b.tables.users.length >= 4); assert.ok(b.tables.jobs.length >= 3);
    assert.equal(b.tables.userSecrets, undefined); assert.equal(b.tables.sessions, undefined);
    assert.ok(!JSON.stringify(b).includes("passwordHash"));
  });
  console.log(`\n${passed} passed`);
};
run().catch((e) => { console.error("FAILED:", e); process.exit(1); });
