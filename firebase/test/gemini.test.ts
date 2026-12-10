// Run with:  npx tsx firebase/test/gemini.test.ts
// The Tutor Assistant through Google Gemini (stand-in), including the web-search sources.
import assert from "node:assert/strict";
import { makeCtx } from "../context";
import { geminiGenerate, hasAi, runAi } from "../ai";
import { makeFakeFirebase } from "./fakeFirestore";

let passed = 0;
const test = async (name: string, fn: () => Promise<void>) => { await fn(); passed++; console.log(`  ok  ${name}`); };

const run = async () => {
  const fb = await makeFakeFirebase();
  let seen: { url: string; key: string | null; body: any } | null = null;
  let reply: { status: number; body: unknown } = { status: 200, body: {} };
  const fetchImpl: typeof fetch = async (input, init) => {
    const url = String(input instanceof Request ? input.url : input);
    if (!url.startsWith("https://generativelanguage.googleapis.com/")) return fb.fetchImpl(input, init);
    seen = { url, key: new Headers(init?.headers).get("x-goog-api-key"), body: JSON.parse(String(init?.body)) };
    return new Response(JSON.stringify(reply.body), { status: reply.status });
  };
  const ctx = makeCtx({ ...fb.env, JWT_SECRET: "x".repeat(32), GEMINI_API_KEY: "G-KEY" }, fetchImpl);
  const actor = { id: 1, role: "admin" };

  console.log("gemini");
  await test("an admin gets the draft; the key goes in a header, not the address; the request is shaped for Gemini", async () => {
    reply = { status: 200, body: { candidates: [{ content: { parts: [{ text: "Here is " }, { text: "your draft." }] }, groundingMetadata: { groundingChunks: [{ web: { uri: "https://a.test/x" } }, { web: { uri: "https://a.test/x" } }, { web: { uri: "https://b.test/y" } }] } }] } };
    const out = await runAi(ctx, { actor, kind: "draft", instructions: "Be brief.", input: "Write a lesson", webSearch: true });
    assert.equal(out.text, "Here is your draft.");
    assert.deepEqual(out.sources, ["https://a.test/x", "https://b.test/y"]);
    assert.equal(seen!.key, "G-KEY");
    assert.ok(!seen!.url.includes("G-KEY"));
    assert.ok(seen!.url.includes("models/gemini-3.8-flash:generateContent"));
    assert.equal(seen!.body.systemInstruction.parts[0].text, "Be brief.");
    assert.equal(seen!.body.contents[0].parts[0].text, "Write a lesson");
    assert.deepEqual(seen!.body.tools, [{ google_search: {} }]);
    assert.equal([...fb.docs.keys()].filter((k) => k.startsWith("aiUsage/")).length, 1, "use is counted");
  });
  await test("a wrong key and a busy service give clear answers", async () => {
    reply = { status: 403, body: { error: { message: "API key not valid" } } };
    await assert.rejects(() => runAi(ctx, { actor, kind: "draft", instructions: "x", input: "y" }), /temporarily unavailable/);
    reply = { status: 429, body: {} };
    await assert.rejects(() => runAi(ctx, { actor, kind: "draft", instructions: "x", input: "y" }), /busy/);
    await assert.rejects(() => runAi(ctx, { actor, kind: "draft", instructions: "x", input: "y", webSearch: true }), /turn off web search/);
    reply = { status: 400, body: { error: { message: "model not found" } } };
    await assert.rejects(() => runAi(ctx, { actor, kind: "draft", instructions: "x", input: "y" }), /400: model not found/);
  });
  await test("an empty answer is reported, and with no key at all the assistant says it is unavailable", async () => {
    reply = { status: 200, body: { candidates: [{ content: { parts: [] } }] } };
    await assert.rejects(() => runAi(ctx, { actor, kind: "draft", instructions: "x", input: "y" }), /didn't return an answer/);
    const none = makeCtx({ ...fb.env, JWT_SECRET: "x".repeat(32) }, fetchImpl);
    assert.equal(hasAi(none), false);
    await assert.rejects(() => runAi(none, { actor, kind: "draft", instructions: "x", input: "y" }), /temporarily unavailable/);
  });
  await test("when Google is overloaded the app retries, then uses the backup model, then says it is busy", async () => {
    const urls: string[] = [];
    const f2: typeof fetch = async (input, init) => {
      const url = String(input instanceof Request ? input.url : input);
      if (!url.includes("generativelanguage")) return fb.fetchImpl(input, init);
      urls.push(url.split("models/")[1].split(":")[0]);
      return urls.length < 3 ? new Response("{}", { status: 503 }) : new Response(JSON.stringify({ candidates: [{ content: { parts: [{ text: "ok from backup" }] } }] }), { status: 200 });
    };
    const c2 = makeCtx({ ...fb.env, JWT_SECRET: "x".repeat(32), GEMINI_API_KEY: "G-KEY" }, f2);
    const out = await geminiGenerate(c2, { system: "s", parts: [{ text: "hi" }], maxTokens: 10 });
    assert.equal(out.text, "ok from backup");
    assert.deepEqual(urls, ["gemini-3.8-flash", "gemini-3.8-flash", "gemini-flash-latest"]);
    const busy = makeCtx({ ...fb.env, JWT_SECRET: "x".repeat(32), GEMINI_API_KEY: "G-KEY" }, (async (i: RequestInfo | URL, n?: RequestInit) => (String(i).includes("generativelanguage") ? new Response("{}", { status: 503 }) : fb.fetchImpl(i, n))) as typeof fetch);
    await assert.rejects(() => geminiGenerate(busy, { system: "s", parts: [{ text: "hi" }], maxTokens: 10 }), /very busy/);
  });
  await test("an image can be sent for the photo check", async () => {
    reply = { status: 200, body: { candidates: [{ content: { parts: [{ text: '{"adult": false}' }] } }] } };
    const out = await geminiGenerate(ctx, { system: "s", parts: [{ inlineData: { mimeType: "image/jpeg", data: "AAAA" } }, { text: "?" }], maxTokens: 60 });
    assert.match(out.text, /"adult": false/);
    assert.equal(seen!.body.contents[0].parts[0].inlineData.data, "AAAA");
    assert.ok(seen!.body.safetySettings.every((s: { threshold: string }) => s.threshold === "BLOCK_NONE"));
  });

  console.log(`\n${passed} tests passed`);
};
run().catch((e) => { console.error("FAILED:", e); process.exit(1); });
