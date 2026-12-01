import assert from "node:assert/strict";
import { makeCtx, type R2Like } from "../context";
import { createJob, jobAct, jobDetail, jobDownload, jobUploadSlot, listJobs, myJobs, placeBid, settleDueJobs } from "../jobs";
import { postLedger, readWallet } from "../money";
import { handlePut } from "../storage";
import { makeFakeFirebase } from "./fakeFirestore";

let passed = 0;
const test = async (name: string, fn: () => Promise<void>) => { await fn(); passed++; console.log(`  ok  ${name}`); };
const run = async () => {
  const fb = await makeFakeFirebase();
  const files = new Map<string, { data: ArrayBuffer; ct?: string }>();
  const FILES: R2Like = {
    put: async (k, v, o) => void files.set(k, { data: v as ArrayBuffer, ct: o?.httpMetadata?.contentType }),
    head: async (k) => (files.has(k) ? { size: files.get(k)!.data.byteLength } : null),
    delete: async (k) => void files.delete(k),
    get: async (k, o) => {
      const f = files.get(k);
      if (!f) return null;
      const bytes = new Uint8Array(f.data).slice(o?.range?.offset ?? 0, o?.range ? o.range.offset + (o.range.length ?? f.data.byteLength) : undefined);
      return { body: new Response(bytes).body, size: f.data.byteLength, httpMetadata: { contentType: f.ct } };
    },
  };
  const ctx = makeCtx({ ...fb.env, JWT_SECRET: "s".repeat(32), FILES }, fb.fetchImpl);
  const u = (id: number, name: string) => fb.seed(`users/${id}`, { id, email: `${name}@x.com`, emailLower: `${name}@x.com`, displayName: name, avatarUrl: null, role: "user", accountType: "worker", suspendedUntil: null, suspensionReason: null, removedAt: null });
  u(1, "poster"); u(2, "worker"); u(3, "other");
  await postLedger(ctx.fs, [{ userId: 1, kind: "deposit", amountKobo: 1_000_000 }]);
  const poster = { id: 1, role: "user" }, worker = { id: 2, role: "user", displayName: "worker" }, other = { id: 3, role: "user", displayName: "other" };
  const bal = async (id: number) => (await readWallet(ctx.fs, id)).balanceKobo;
  const mk = async (price = 100_000) => (await createJob(ctx, poster, { title: "Design a logo", description: "x".repeat(40), category: "Design", priceKobo: price })).id;
  const upload = async (jobId: number, bytes: Uint8Array) => {
    const slot = await jobUploadSlot(ctx, worker, { jobId, fileType: "pdf", sizeBytes: bytes.length });
    const res = await handlePut(new Request(`https://x.test${slot.presignedUrl}`, { method: "PUT", headers: { "content-type": "application/pdf" }, body: bytes }), ctx);
    assert.equal(res.status, 200);
    return slot.fileKey;
  };
  const pdf = new Uint8Array([0x25, 0x50, 0x44, 0x46, 1, 2, 3, 4]);

  console.log("jobs");
  let id = 0, bidId = 0;
  await test("posting, bidding (once per worker) and listing", async () => {
    id = await mk();
    await assert.rejects(placeBid(ctx, { id: 1, displayName: "poster" }, { jobId: id, hours: 5 }), /own job/);
    await placeBid(ctx, worker, { jobId: id, hours: 5, message: "hi" });
    await placeBid(ctx, worker, { jobId: id, hours: 3 });
    await placeBid(ctx, other, { jobId: id, hours: 8 });
    const d = await jobDetail(ctx, poster, id);
    assert.equal(d.bids.length, 2);
    assert.equal(d.bids[0].hours, 3);
    bidId = d.bids[0].id;
    const l = await listJobs(ctx, worker, {});
    assert.equal(l.jobs.length, 1);
    assert.equal(l.jobs[0].bidCount, 2);
    assert.equal(l.jobs[0].myBidHours, 3);
    assert.equal((await listJobs(ctx, worker, { q: "nothing" })).jobs.length, 0);
    assert.equal((await jobDetail(ctx, other, id)).bids.length, 1); // others only see their own bid
  });
  await test("accepting holds the money; only the poster can; not twice", async () => {
    await assert.rejects(jobAct(ctx, worker, { jobId: id, action: "accept", bidId }), /Only the person/);
    await jobAct(ctx, poster, { jobId: id, action: "accept", bidId });
    assert.equal(await bal(1), 900_000);
    await assert.rejects(jobAct(ctx, poster, { jobId: id, action: "accept", bidId }), /already has a worker/);
    assert.equal(await bal(1), 900_000);
    assert.equal((await jobDetail(ctx, poster, id)).status, "assigned");
  });
  await test("not enough money means no worker is chosen", async () => {
    const j = await mk(5_000_000);
    await placeBid(ctx, worker, { jobId: j, hours: 2 });
    const bid = (await jobDetail(ctx, poster, j)).bids[0];
    await assert.rejects(jobAct(ctx, poster, { jobId: j, action: "accept", bidId: bid.id }), /Insufficient/);
    assert.equal((await jobDetail(ctx, poster, j)).status, "open");
    await jobAct(ctx, poster, { jobId: j, action: "cancel" });
  });
  await test("delivery needs a real file; then revision, approval and payment", async () => {
    await assert.rejects(jobUploadSlot(ctx, other, { jobId: id, fileType: "pdf", sizeBytes: 8 }), /can't deliver/);
    const bad = await upload(id, new Uint8Array([1, 2, 3, 4, 5, 6, 7, 8]));
    await assert.rejects(jobAct(ctx, worker, { jobId: id, action: "submit", fileKey: bad, fileName: "a.pdf" }), /valid PDF/);
    await assert.rejects(jobAct(ctx, worker, { jobId: id, action: "submit", fileKey: `job-file/${id}/2/nope.pdf`, fileName: "a.pdf" }), /didn't finish/);
    const key = await upload(id, pdf);
    await jobAct(ctx, worker, { jobId: id, action: "submit", fileKey: key, fileName: "logo.pdf", note: "done" });
    assert.equal((await jobDetail(ctx, poster, id)).status, "submitted");
    await assert.rejects(jobDownload(ctx, poster, id), /Approve and pay/);
    await jobAct(ctx, poster, { jobId: id, action: "revision", note: "make it bigger" });
    assert.equal((await jobDetail(ctx, worker, id)).status, "assigned");
    await jobAct(ctx, worker, { jobId: id, action: "submit", fileKey: key, fileName: "logo.pdf" });
    await jobAct(ctx, poster, { jobId: id, action: "approve" });
    const d = await jobDetail(ctx, poster, id);
    assert.equal(d.status, "paid");
    assert.equal(await bal(2), d.workerKobo);
    assert.ok(d.workerKobo > 0 && d.workerKobo < 100_000);
    await assert.rejects(jobAct(ctx, poster, { jobId: id, action: "approve" }), /can't be paid/);
    assert.equal(await bal(2), d.workerKobo); // paid once
    assert.ok((await jobDownload(ctx, poster, id)).url.includes("/_api/files/get"));
    assert.equal((await myJobs(ctx, worker)).earnedKobo, d.workerKobo);
  });
  await test("silence for 3 days pays the worker automatically, once", async () => {
    const j = await mk();
    await placeBid(ctx, worker, { jobId: j, hours: 2 });
    await jobAct(ctx, poster, { jobId: j, action: "accept", bidId: (await jobDetail(ctx, poster, j)).bids[0].id });
    const key = await upload(j, pdf);
    await jobAct(ctx, worker, { jobId: j, action: "submit", fileKey: key, fileName: "w.pdf" });
    const before = await bal(2);
    fb.seed(`jobs/${j}`, { ...(await ctx.fs.get<Record<string, unknown>>(`jobs/${j}`))!.data, autoReleaseAt: new Date(Date.now() - 1000) });
    await settleDueJobs(ctx);
    await settleDueJobs(ctx);
    assert.ok((await bal(2)) > before);
    assert.equal((await bal(2)) - before, (await jobDetail(ctx, worker, j)).workerKobo);
  });
  await test("disputes freeze the money; an overdue job can be refunded in full", async () => {
    const j = await mk();
    await placeBid(ctx, worker, { jobId: j, hours: 1 });
    await jobAct(ctx, poster, { jobId: j, action: "accept", bidId: (await jobDetail(ctx, poster, j)).bids[0].id });
    await assert.rejects(jobAct(ctx, poster, { jobId: j, action: "refund" }), /more than a day late/);
    const before = await bal(1);
    fb.seed(`jobs/${j}`, { ...(await ctx.fs.get<Record<string, unknown>>(`jobs/${j}`))!.data, dueAt: new Date(Date.now() - 3 * 86_400_000) });
    await jobAct(ctx, poster, { jobId: j, action: "refund" });
    assert.equal((await bal(1)) - before, 100_000);
    const k = await mk();
    await placeBid(ctx, worker, { jobId: k, hours: 1 });
    await jobAct(ctx, poster, { jobId: k, action: "accept", bidId: (await jobDetail(ctx, poster, k)).bids[0].id });
    await jobAct(ctx, worker, { jobId: k, action: "dispute", reason: "poster is not responding to me" });
    assert.equal((await jobDetail(ctx, poster, k)).status, "disputed");
    await assert.rejects(jobAct(ctx, poster, { jobId: k, action: "approve" }), /can't be paid/);
  });
};
run().then(() => console.log(`\n${passed} passed`)).catch((e) => { console.error(e); process.exit(1); });
