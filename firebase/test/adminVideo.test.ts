import assert from "node:assert/strict";
import { makeCtx, type R2Like } from "../context";
import { publishVideo, videoImage, videoOutline, videoScenes, videoUploadSlot } from "../adminVideo";
import { handlePut } from "../storage";
import { makeFakeFirebase } from "./fakeFirestore";

let passed = 0;
const test = async (name: string, fn: () => Promise<void>) => { await fn(); passed++; console.log(`  ok  ${name}`); };
const run = async () => {
  const fb = await makeFakeFirebase();
  const files = new Map<string, ArrayBuffer>();
  const FILES: R2Like = { put: async (k, v) => void files.set(k, v as ArrayBuffer), head: async (k) => (files.has(k) ? { size: files.get(k)!.byteLength } : null), delete: async (k) => void files.delete(k), get: async () => null };
  let aiText = "";
  let imageStatus = 200;
  const fetchImpl: typeof fetch = async (input, init) => {
    const url = String(input);
    if (url === "https://api.anthropic.com/v1/messages") return new Response(JSON.stringify({ content: [{ type: "text", text: aiText }] }));
    if (url === "https://api.openai.com/v1/images/generations") return new Response(JSON.stringify({ data: [{ b64_json: "QUJD" }] }), { status: imageStatus });
    return fb.fetchImpl(input, init);
  };
  const base = { ...fb.env, JWT_SECRET: "s".repeat(32), ANTHROPIC_API_KEY: "k", FILES };
  const ctx = makeCtx({ ...base, OPENAI_API_KEY: "o" }, fetchImpl);
  const admin = { id: 3, role: "admin" };
  const brief = { kind: "educational", minutes: 2, topic: "How to save money", characters: "", ideas: "", tone: "warm" };
  console.log("video studio");
  await test("outline: sections sized for the length; missing titles are filled in; unreadable plans refused", async () => {
    aiText = '{"title":"Saving money","look":"flat cartoon","sections":[{"title":"Why save","summary":"Reasons"}]}';
    const o = await videoOutline(ctx, admin, brief);
    assert.equal(o.title, "Saving money"); assert.equal(o.look, "flat cartoon");
    assert.ok(o.sections.length >= 1); assert.equal(o.sections[0].title, "Why save");
    if (o.sections.length > 1) assert.equal(o.sections[1].title, "Part 2");
    assert.equal(o.sections.reduce((t, s) => t + s.scenes, 0), 4); // a 2-minute video is 4 half-minute scenes
    aiText = "nope";
    await assert.rejects(videoOutline(ctx, admin, brief), /plan couldn't be read/);
  });
  await test("scenes: only well-formed scenes are kept, at most the number asked for", async () => {
    const narr = "This is what the presenter says over this picture.";
    aiText = JSON.stringify({ scenes: [{ narration: narr, imagePrompt: "A family at a table" }, { narration: "short", imagePrompt: "x" }, { narration: narr + " two", imagePrompt: "A market stall in Lagos" }, { narration: narr + " three", imagePrompt: "A bank counter scene" }] });
    const r = await videoScenes(ctx, admin, { ...brief, title: "T", look: "", sections: [{ title: "A", summary: "s", scenes: 2 }], index: 0, recap: "" });
    assert.equal(r.scenes.length, 2);
    await assert.rejects(videoScenes(ctx, admin, { ...brief, title: "T", look: "", sections: [{ title: "A", summary: "s", scenes: 2 }], index: 5, recap: "" }), /doesn't exist/);
    aiText = '{"scenes":[]}';
    await assert.rejects(videoScenes(ctx, admin, { ...brief, title: "T", look: "", sections: [{ title: "A", summary: "s", scenes: 2 }], index: 0, recap: "" }), /couldn't be read/);
  });
  await test("pictures: drawn with the OpenAI key; clear message when it isn't connected or is busy", async () => {
    const r = await videoImage(ctx, admin, { prompt: "A family at a table", look: "flat", better: false });
    assert.equal(r.dataUrl, "data:image/jpeg;base64,QUJD");
    const none = makeCtx(base, fetchImpl);
    await assert.rejects(videoImage(none, admin, { prompt: "A family at a table", look: "", better: false }), /temporarily unavailable/);
    imageStatus = 429; await assert.rejects(videoImage(ctx, admin, { prompt: "A family at a table", look: "", better: false }), /busy/);
    imageStatus = 200;
  });
  await test("upload then publish: becomes a pinned news post with the video link; refused if the file never arrived", async () => {
    const slot = await videoUploadSlot(ctx, 4);
    assert.match(slot.videoKey, /^studio\/[0-9a-f-]{36}\.mp4$/);
    await assert.rejects(publishVideo(ctx, admin, { videoKey: slot.videoKey, title: "Welcome video", body: "Watch this", category: "news", pinned: true }), /didn't finish/);
    const put = await handlePut(new Request(`https://x.test${slot.presignedUrl}`, { method: "PUT", headers: { "content-type": "video/mp4" }, body: new Uint8Array([1, 2, 3, 4]) }), ctx);
    assert.equal(put.status, 200);
    const r = await publishVideo(ctx, admin, { videoKey: slot.videoKey, title: "Welcome video", body: "Watch this", category: "news", pinned: true, imageUrl: "javascript:bad" });
    const post = fb.read(`newsPosts/${r.id}`)!;
    assert.equal(post.videoUrl, `/_api/files/public/${slot.videoKey}`); assert.equal(post.published, true); assert.equal(post.pinned, true); assert.equal(post.imageUrl, null);
  });
  console.log(`\n${passed} passed`);
};
run().catch((e) => { console.error("FAILED:", e); process.exit(1); });
