// Run with:  npx tsx firebase/test/passwords.test.ts
// Passwords through Firebase Auth (stand-in), so login stays inside the Cloudflare Free plan's CPU limit.
import assert from "node:assert/strict";
import { hash } from "bcryptjs";
import superjson from "superjson";
import { makeCtx } from "../context";
import { login } from "../endpoints/auth";
import { resetPassword } from "../endpoints/account";
import { checkPassword, hashPassword, authUid, FB_MARKER } from "../passwords";
import { sha256Hex } from "../crypto";
import { makeFakeFirebase } from "./fakeFirestore";
import { importPasswords } from "../migrate/authImport";

let passed = 0;
const test = async (name: string, fn: () => Promise<void>) => { await fn(); passed++; console.log(`  ok  ${name}`); };
const post = (path: string, body: unknown) => new Request(`https://x.test${path}`, { method: "POST", headers: { "content-type": "application/json" }, body: superjson.stringify(body) });

const run = async () => {
  const fb = await makeFakeFirebase();
  // a tiny Firebase Auth: users by localId
  const users = new Map<string, { email: string; password: string }>();
  const authCalls: string[] = [];
  const fetchImpl: typeof fetch = async (input, init) => {
    const url = String(input instanceof Request ? input.url : input);
    if (!url.startsWith("https://identitytoolkit.googleapis.com/")) return fb.fetchImpl(input, init);
    const body = JSON.parse(String(init?.body ?? "{}"));
    const j = (b: unknown, s = 200) => new Response(JSON.stringify(b), { status: s });
    authCalls.push(url.split("/v1/")[1].split("?")[0]);
    if (url.includes("accounts:signInWithPassword")) {
      if (!url.includes("key=KEY123")) return j({ error: { message: "API_KEY_INVALID" } }, 400);
      const u = [...users.values()].find((x) => x.email === body.email);
      if (!u) return j({ error: { message: "EMAIL_NOT_FOUND" } }, 400);
      return u.password === body.password ? j({ localId: "x" }) : j({ error: { message: "INVALID_PASSWORD" } }, 400);
    }
    assert.ok((init?.headers as Record<string, string>).authorization?.startsWith("Bearer "), "admin calls carry a token");
    if (url.endsWith("accounts:update")) {
      const u = users.get(body.localId);
      if (!u) return j({ error: { message: "USER_NOT_FOUND" } }, 400);
      u.password = body.password;
      return j({});
    }
    if (url.endsWith("/accounts")) { users.set(body.localId, { email: body.email, password: body.password }); return j({}); }
    return j({ error: { message: "unsupported" } }, 400);
  };
  const base = { ...fb.env, JWT_SECRET: "test-secret-test-secret-test-secret" };
  const ctx = makeCtx({ ...base, FIREBASE_API_KEY: "KEY123" }, fetchImpl);

  console.log("passwords");
  await test("creating then changing a password works", async () => {
    assert.equal(await hashPassword(ctx, "ada@example.com", "first-pass"), FB_MARKER);
    assert.equal(users.get(await authUid("ada@example.com"))?.password, "first-pass");
    await hashPassword(ctx, "ada@example.com", "second-pass");
    assert.equal(users.size, 1);
    assert.equal(await checkPassword(ctx, "ada@example.com", "second-pass", FB_MARKER), true);
    assert.equal(await checkPassword(ctx, "ada@example.com", "first-pass", FB_MARKER), false);
    assert.equal(await checkPassword(ctx, "nobody@example.com", "x", FB_MARKER), false);
  });
  await test("old bcrypt hashes still work, and without a key bcrypt is used", async () => {
    assert.equal(await checkPassword(ctx, "a@b.c", "pw12345678", await hash("pw12345678", 4)), true);
    const plain = makeCtx(base, fetchImpl);
    const h = await hashPassword(plain, "a@b.c", "pw12345678");
    assert.notEqual(h, FB_MARKER);
    assert.equal(await checkPassword(plain, "a@b.c", "pw12345678", h), true);
    await assert.rejects(() => checkPassword(plain, "a@b.c", "x", FB_MARKER), /FIREBASE_API_KEY/);
  });
  await test("a wrong API key is a clear error, not a wrong-password answer", async () => {
    const bad = makeCtx({ ...base, FIREBASE_API_KEY: "WRONG" }, fetchImpl);
    await assert.rejects(() => checkPassword(bad, "ada@example.com", "second-pass", FB_MARKER), /problem/);
  });

  console.log("login with Firebase Auth");
  fb.seed("users/7", { id: 7, email: "Ada@Example.com", emailLower: "ada@example.com", displayName: "Ada", avatarUrl: null, role: "user", accountType: "worker", suspendedUntil: null, suspensionReason: null, removedAt: null });
  fb.seed("userSecrets/7", { passwordHash: FB_MARKER });
  await test("right password signs in, wrong one is refused", async () => {
    const bad = await login(post("/_api/auth/login_with_password", { email: "ada@example.com", password: "nope-nope" }), ctx);
    assert.equal(bad.status, 401);
    const ok = await login(post("/_api/auth/login_with_password", { email: "ADA@example.com", password: "second-pass" }), ctx);
    assert.equal(ok.status, 200);
    assert.ok((ok.headers.get("set-cookie") ?? "").length > 0);
  });

  console.log("reset");
  await test("a wrong reset link changes nothing; a right one changes the Firebase password", async () => {
    const before = authCalls.length;
    const bad = await resetPassword(post("/_api/auth/reset_password", { token: "a".repeat(64), password: "brand-new-pass" }), ctx);
    assert.equal(bad.status, 400);
    assert.equal(authCalls.length, before, "no call to Firebase Auth for a bad link");
    const token = "b".repeat(64);
    fb.seed(`passwordResets/${await sha256Hex(token)}`, { userId: 7, usedAt: null, expiresAt: new Date(Date.now() + 3_600_000), createdAt: new Date() });
    const good = await resetPassword(post("/_api/auth/reset_password", { token, password: "brand-new-pass" }), ctx);
    assert.equal(good.status, 200);
    assert.equal(users.get(await authUid("ada@example.com"))?.password, "brand-new-pass");
    assert.equal((fb.read("userSecrets/7") as { passwordHash: string }).passwordHash, FB_MARKER);
  });

  console.log("Cloudflare rule");
  await test("the default fetch works when called as a method (Workers throw 'Illegal invocation' otherwise)", async () => {
    const real = globalThis.fetch;
    let called = 0;
    globalThis.fetch = function (this: unknown) {
      if (this !== undefined && this !== globalThis) throw new TypeError("Illegal invocation");
      called++;
      return Promise.resolve(new Response("{}"));
    } as typeof fetch;
    try {
      const c = makeCtx(base);
      await c.fetch("https://example.test/");
      await (c.fs as unknown as { fetchImpl: typeof fetch }).fetchImpl("https://example.test/");
      assert.equal(called, 2);
    } finally {
      globalThis.fetch = real;
    }
  });

  console.log("moving old passwords");
  await test("bcrypt passwords are sent to Firebase Auth and replaced by the marker; people already moved are skipped", async () => {
    fb.seed("users/21", { id: 21, email: "Old@Example.com", emailLower: "old@example.com" });
    fb.seed("userSecrets/21", { passwordHash: "$2b$10$abcdefghijklmnopqrstuuABCDEFGHIJKLMNOPQRSTUVWXYZ0123456" });
    let sent: { hashAlgorithm: string; users: { localId: string; email: string; passwordHash: string }[] } | null = null;
    const f: typeof fetch = async (input, init) => {
      const url = String(input instanceof Request ? input.url : input);
      if (!url.includes("accounts:batchCreate")) return fb.fetchImpl(input, init);
      sent = JSON.parse(String(init?.body));
      return new Response("{}", { status: 200 });
    };
    const dry = await importPasswords(fb.env, { write: false, fetchImpl: f, log: () => {} });
    assert.equal(dry.planned, 1);
    assert.equal(sent, null);
    const r = await importPasswords(fb.env, { write: true, fetchImpl: f, log: () => {} });
    assert.equal(r.moved, 1);
    assert.equal(sent!.hashAlgorithm, "BCRYPT");
    assert.equal(sent!.users[0].email, "old@example.com");
    assert.equal(sent!.users[0].localId, await authUid("old@example.com"));
    assert.equal((fb.read("userSecrets/21") as { passwordHash: string }).passwordHash, FB_MARKER);
    sent = null;
    assert.equal((await importPasswords(fb.env, { write: true, fetchImpl: f, log: () => {} })).moved, 0);
    assert.equal(sent, null);
  });

  console.log(`\n${passed} tests passed`);
};
run().catch((e) => { console.error("FAILED:", e); process.exit(1); });
