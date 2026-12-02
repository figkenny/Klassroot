// Run with:  npx tsx firebase/test/storageFallback.test.ts
// Uploads work without R2: small files are kept in Firestore.
import assert from "node:assert/strict";
import { makeCtx } from "../context";
import { getInfo, handleGetPublic, handlePut, publicUrl, uploadSlot, deleteFile } from "../storage";
import { makeFakeFirebase } from "./fakeFirestore";

let passed = 0;
const test = async (name: string, fn: () => Promise<void>) => { await fn(); passed++; console.log(`  ok  ${name}`); };
const run = async () => {
  const fb = await makeFakeFirebase();
  const ctx = makeCtx({ ...fb.env, JWT_SECRET: "s".repeat(32) }, fb.fetchImpl); // no FILES binding
  const put = (url: string, body: BodyInit, ct: string) => handlePut(new Request(`https://x.test${url}`, { method: "PUT", headers: { "content-type": ct }, body }), ctx);
  const big = new Uint8Array(1_500_000).map((_, i) => (i * 7) % 256); // three pieces

  console.log("files without R2");
  await test("a profile picture can be uploaded, found and served (also a 3-piece file, byte for byte)", async () => {
    for (const [name, bytes] of [["avatar/7/a.png", new Uint8Array([137, 80, 78, 71, 9, 8, 7])], ["avatar/7/big.png", big]] as const) {
      const slot = await uploadSlot(ctx, { visibility: "public", filename: name, contentType: "image/png", sizeBytes: bytes.length });
      assert.ok(slot.ok, "slot");
      if (!slot.ok) return;
      assert.equal((await put(slot.presignedUrl, bytes, "image/png")).status, 200);
      assert.deepEqual(await getInfo(ctx, { visibility: "public", filename: name }), { ok: true, exists: true, sizeBytes: bytes.length });
      const res = await handleGetPublic(new Request(`https://x.test${publicUrl(name)}`), ctx);
      assert.equal(res.status, 200);
      assert.equal(res.headers.get("content-type"), "image/png");
      assert.deepEqual(new Uint8Array(await res.arrayBuffer()), bytes);
    }
  });
  await test("a range request, replacing a file with a smaller one, and deleting all work", async () => {
    const name = "avatar/7/big.png";
    const res = await handleGetPublic(new Request(`https://x.test${publicUrl(name)}`, { headers: { range: "bytes=599998-600003" } }), ctx);
    assert.equal(res.status, 206);
    assert.deepEqual(new Uint8Array(await res.arrayBuffer()), big.subarray(599998, 600004));
    const slot = await uploadSlot(ctx, { visibility: "public", filename: name, contentType: "image/png", sizeBytes: 5 });
    if (!slot.ok) throw new Error("slot");
    await put(slot.presignedUrl, new Uint8Array([1, 2, 3, 4, 5]), "image/png");
    assert.equal([...fb.docs.keys()].filter((k) => k.startsWith("storedFilePieces/")).length, 2, "old extra pieces are removed (1 for a.png + 1 for the new file)");
    await deleteFile(ctx, { visibility: "public", filename: name });
    assert.equal((await getInfo(ctx, { visibility: "public", filename: name })).exists, false);
    assert.equal((await handleGetPublic(new Request(`https://x.test${publicUrl(name)}`), ctx)).status, 404);
  });
  await test("files over the built-in limit are refused clearly", async () => {
    assert.equal((await uploadSlot(ctx, { visibility: "public", filename: "v.mp4", contentType: "video/mp4", sizeBytes: 5_000_000 })).ok, false);
  });

  console.log(`\n${passed} tests passed`);
};
run().catch((e) => { console.error("FAILED:", e); process.exit(1); });
