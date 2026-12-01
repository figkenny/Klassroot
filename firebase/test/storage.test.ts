import assert from "node:assert/strict";
import { makeCtx, type R2Like } from "../context";
import { getInfo, handleGetPrivate, handleGetPublic, handlePut, publicUrl, signedPrivateUrl, uploadSlot } from "../storage";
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
      const bytes = new Uint8Array(f.data).slice(o?.range?.offset ?? 0, o?.range ? (o.range.offset + (o.range.length ?? f.data.byteLength)) : undefined);
      return { body: new Response(bytes).body, size: f.data.byteLength, httpMetadata: { contentType: f.ct } };
    },
  };
  const ctx = makeCtx({ ...fb.env, JWT_SECRET: "s".repeat(32), FILES }, fb.fetchImpl);
  const put = (url: string, body: BodyInit, ct: string) => handlePut(new Request(`https://x.test${url}`, { method: "PUT", headers: { "content-type": ct }, body }), ctx);
  const png = new Uint8Array([137, 80, 78, 71, 1, 2, 3, 4]);

  console.log("files");
  await test("a slot lets the browser upload exactly that file (same name, type and size limit) within 15 minutes", async () => {
    const slot = await uploadSlot(ctx, { visibility: "private", filename: "job-file/1/2/a.png", contentType: "image/png", sizeBytes: 8 });
    assert.ok(slot.ok);
    if (!slot.ok) return;
    assert.equal((await put(slot.presignedUrl, png, "image/png")).status, 200);
    assert.deepEqual(await getInfo(ctx, { visibility: "private", filename: "job-file/1/2/a.png" }), { ok: true, exists: true, sizeBytes: 8 });
  });
  await test("wrong signature, wrong type, too big and expired slots are refused", async () => {
    const slot = await uploadSlot(ctx, { visibility: "private", filename: "x.png", contentType: "image/png", sizeBytes: 8 });
    if (!slot.ok) throw new Error("slot");
    assert.equal((await put(slot.presignedUrl.replace("x.png", "y.png"), png, "image/png")).status, 403);
    assert.equal((await put(slot.presignedUrl, png, "text/html")).status, 400);
    assert.equal((await put(slot.presignedUrl, new Uint8Array(20), "image/png")).status, 400);
    assert.equal((await put(slot.presignedUrl.replace(/e=\d+/, "e=1"), png, "image/png")).status, 403);
    assert.equal((await getInfo(ctx, { visibility: "private", filename: "x.png" })).exists, false);
  });
  await test("private files open only through a signed, expiring link", async () => {
    const url = await signedPrivateUrl(ctx, "job-file/1/2/a.png", 300);
    const ok = await handleGetPrivate(new Request(`https://x.test${url}`), ctx);
    assert.equal(ok.status, 200);
    assert.deepEqual(new Uint8Array(await ok.arrayBuffer()), png);
    assert.equal((await handleGetPrivate(new Request(`https://x.test${url.replace("a.png", "b.png")}`), ctx)).status, 403);
    const old = await signedPrivateUrl(ctx, "job-file/1/2/a.png", -5);
    assert.equal((await handleGetPrivate(new Request(`https://x.test${old}`), ctx)).status, 403);
    const ranged = await handleGetPrivate(new Request(`https://x.test${url}`, { headers: { range: "bytes=0-3" } }), ctx);
    assert.equal(ranged.status, 206);
    assert.equal((await ranged.arrayBuffer()).byteLength, 4);
  });
  await test("public files are served by name and cannot reach private ones", async () => {
    const slot = await uploadSlot(ctx, { visibility: "public", filename: "studio/v.mp4", contentType: "video/mp4", sizeBytes: 8 });
    if (!slot.ok) throw new Error("slot");
    await put(slot.presignedUrl, png, "video/mp4");
    const res = await handleGetPublic(new Request(`https://x.test${publicUrl("studio/v.mp4")}`), ctx);
    assert.equal(res.status, 200);
    assert.equal(res.headers.get("content-type"), "video/mp4");
    assert.equal((await handleGetPublic(new Request(`https://x.test${publicUrl("job-file/1/2/a.png")}`), ctx)).status, 404);
    assert.equal((await handleGetPublic(new Request("https://x.test/_api/files/public/../private/job-file/1/2/a.png"), ctx)).status, 404);
  });
  console.log(`\n${passed} tests passed`);
};
run().catch((e) => { console.error("FAILED:", e); process.exit(1); });
