// Run with:  npx tsx firebase/test/auth.test.ts
// Tests the Firestore connection and sign-in against an in-memory stand-in for Firestore (no Firebase project needed).
import assert from "node:assert/strict";
import { hash } from "bcryptjs";
import superjson from "superjson";
import { makeCtx } from "../context";
import { login, logout, session } from "../endpoints/auth";
import { fromValue, toValue, buildStructuredQuery } from "../firestore";
import { makeFakeFirebase } from "./fakeFirestore";

let passed = 0;
const test = async (name: string, fn: () => Promise<void>) => {
  await fn();
  passed++;
  console.log(`  ok  ${name}`);
};

const post = (path: string, body: unknown, cookie?: string) =>
  new Request(`https://x.test${path}`, { method: "POST", headers: { "content-type": "application/json", ...(cookie ? { cookie } : {}) }, body: superjson.stringify(body) });
const cookieOf = (res: Response) => (res.headers.get("set-cookie") ?? "").split(";")[0];

const run = async () => {
  const fb = await makeFakeFirebase();
  const ctx = makeCtx({ ...fb.env, JWT_SECRET: "test-secret-test-secret-test-secret" }, fb.fetchImpl);
  const now = new Date();
  fb.seed("users/7", { id: 7, email: "Ada@Example.com", emailLower: "ada@example.com", displayName: "Ada", avatarUrl: null, role: "user", accountType: "worker", suspendedUntil: null, suspensionReason: null, removedAt: null });
  fb.seed("userSecrets/7", { passwordHash: await hash("correct-horse", 4) });
  fb.seed("users/8", { id: 8, email: "bad@example.com", emailLower: "bad@example.com", displayName: "Bad", avatarUrl: null, role: "user", accountType: "worker", suspendedUntil: new Date(now.getTime() + 86_400_000), suspensionReason: "spam", removedAt: null });
  fb.seed("userSecrets/8", { passwordHash: await hash("pw12345", 4) });

  console.log("values");
  await test("values survive a round trip", async () => {
    const original = { a: 1, b: 1.5, c: "x", d: true, e: null, f: [1, "2"], g: { h: new Date("2026-12-01T10:00:00Z") } };
    assert.deepEqual(fromValue(toValue(original)), original);
    assert.deepEqual(toValue(5), { integerValue: "5" });
  });
  await test("queries are built with the right filters", async () => {
    const q = buildStructuredQuery("sessions", { where: [["userId", "==", 7], ["status", "in", ["a", "b"]]], orderBy: [["createdAt", "desc"]], limit: 3 }) as Record<string, unknown>;
    assert.equal((q.where as { compositeFilter: { op: string } }).compositeFilter.op, "AND");
    assert.equal(q.limit, 3);
  });

  console.log("sign-in");
  await test("wrong password is refused and counted", async () => {
    const res = await login(post("/_api/auth/login_with_password", { email: "ada@example.com", password: "nope" }), ctx);
    assert.equal(res.status, 401);
    assert.equal((fb.read("loginAttempts/ada@example.com".replace("@", "~40")) as { failed: number } | null)?.failed, 1);
  });
  await test("unknown email gets the same answer", async () => {
    const res = await login(post("/_api/auth/login_with_password", { email: "nobody@example.com", password: "x" }), ctx);
    assert.equal(res.status, 401);
    assert.equal(superjson.parse<{ message: string }>(await res.text()).message, "Invalid email or password");
  });
  let cookie = "";
  await test("right password signs in (email case ignored) and sets a cookie", async () => {
    const res = await login(post("/_api/auth/login_with_password", { email: "ADA@example.com", password: "correct-horse" }), ctx);
    assert.equal(res.status, 200);
    const body = superjson.parse<{ user: { id: number; email: string } }>(await res.text());
    assert.equal(body.user.id, 7);
    cookie = cookieOf(res);
    assert.match(cookie, /^floot_built_app_session=/);
    assert.ok([...fb.docs.keys()].some((k) => k.startsWith("sessions/")));
  });
  await test("the session is valid", async () => {
    const res = await session(new Request("https://x.test/_api/auth/session", { headers: { cookie } }), ctx);
    assert.equal(res.status, 200);
    assert.equal(superjson.parse<{ user: { displayName: string } }>(await res.text()).user.displayName, "Ada");
  });
  await test("no cookie means signed out", async () => {
    const res = await session(new Request("https://x.test/_api/auth/session"), ctx);
    assert.equal(res.status, 401);
  });
  await test("a suspended account is told why, and gets no session", async () => {
    const before = [...fb.docs.keys()].filter((k) => k.startsWith("sessions/")).length;
    const res = await login(post("/_api/auth/login_with_password", { email: "bad@example.com", password: "pw12345" }), ctx);
    assert.equal(res.status, 403);
    assert.match(superjson.parse<{ message: string }>(await res.text()).message, /suspended.*spam/);
    assert.equal([...fb.docs.keys()].filter((k) => k.startsWith("sessions/")).length, before);
  });
  await test("logout deletes the stored session, so a copied cookie stops working", async () => {
    const out = await logout(new Request("https://x.test/_api/auth/logout", { method: "POST", headers: { cookie } }), ctx);
    assert.equal(out.status, 200);
    const res = await session(new Request("https://x.test/_api/auth/session", { headers: { cookie } }), ctx);
    assert.equal(res.status, 401);
  });
  await test("five wrong passwords lock the account, even for the right password", async () => {
    for (let i = 0; i < 5; i++) await login(post("/_api/auth/login_with_password", { email: "ada@example.com", password: `wrong${i}` }), ctx);
    const res = await login(post("/_api/auth/login_with_password", { email: "ada@example.com", password: "correct-horse" }), ctx);
    assert.equal(res.status, 429);
    assert.match(superjson.parse<{ message: string }>(await res.text()).message, /locked/);
  });
  await test("a removed user's sessions are all revoked", async () => {
    fb.seed("users/9", { id: 9, email: "gone@example.com", emailLower: "gone@example.com", displayName: "Gone", avatarUrl: null, role: "user", accountType: "worker", suspendedUntil: null, suspensionReason: null, removedAt: null });
    fb.seed("userSecrets/9", { passwordHash: await hash("pw12345", 4) });
    const res = await login(post("/_api/auth/login_with_password", { email: "gone@example.com", password: "pw12345" }), ctx);
    const c = cookieOf(res);
    const cur = fb.read("users/9") as Record<string, unknown>;
    fb.seed("users/9", { ...cur, removedAt: new Date() });
    const after = await session(new Request("https://x.test/_api/auth/session", { headers: { cookie: c } }), ctx);
    assert.equal(after.status, 401);
  });
  await test("the access token is fetched once and reused", async () => {
    assert.equal(fb.calls.filter((c) => c === "token").length, 1);
  });

  console.log(`\n${passed} tests passed`);
};

run().catch((e) => {
  console.error("FAILED:", e);
  process.exit(1);
});
