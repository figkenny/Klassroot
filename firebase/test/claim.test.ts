import assert from "node:assert/strict";
import { hash } from "bcryptjs";
import superjson from "superjson";
import { makeCtx } from "../context";
import { login } from "../endpoints/auth";
import { claimGet, claimPost, setupPost } from "../endpoints/claim";
import { importInvites } from "../adminOps";
import { makeFakeFirebase } from "./fakeFirestore";

let passed = 0;
const test = async (name: string, fn: () => Promise<void>) => { await fn(); passed++; console.log(`  ok  ${name}`); };
const post = (path: string, body: unknown, cookie?: string) => new Request(`https://x.test${path}`, { method: "POST", headers: { "content-type": "application/json", ...(cookie ? { cookie } : {}) }, body: superjson.stringify(body) });
const cookieOf = (res: Response) => (res.headers.get("set-cookie") ?? "").split(";")[0];
const run = async () => {
  const fb = await makeFakeFirebase();
  const ctx = makeCtx({ ...fb.env, JWT_SECRET: "s".repeat(32), ADMIN_SETUP_KEY: "owner-key-123" }, fb.fetchImpl);
  console.log("claim + setup");
  await test("an invited person sees their name, sets a password, is signed in, and the link works once", async () => {
    await importInvites(ctx, "Ngozi Eze, Ngozi@x.com");
    const inv = [...fb.docs.keys()].filter((k) => k.startsWith("invites/")).map((k) => fb.read(k)!)[0];
    const token = String(inv.token);
    const seen = await claimGet(new Request(`https://x.test/_api/claim?token=${token}`), ctx);
    assert.deepEqual(superjson.parse(await seen.text()), { displayName: "Ngozi Eze", email: "ngozi@x.com" });
    assert.equal((await claimGet(new Request("https://x.test/_api/claim?token=nope"), ctx)).status, 404);
    assert.equal((await claimPost(post("/_api/claim", { token, password: "short" }), ctx)).status, 400);
    const ok = await claimPost(post("/_api/claim", { token, password: "long-enough-pw" }), ctx);
    assert.equal(ok.status, 200);
    const body = superjson.parse<{ user: { id: number; email: string; role: string } }>(await ok.text());
    assert.equal(body.user.email, "ngozi@x.com"); assert.equal(body.user.role, "user");
    assert.match(cookieOf(ok), /=/);
    const u = fb.read(`users/${body.user.id}`)!;
    assert.equal(u.displayName, "Ngozi Eze"); assert.equal(u.accountType, "worker");
    assert.equal(fb.read(`invites/${inv.id}`)!.claimedUserId, body.user.id);
    assert.equal((await claimGet(new Request(`https://x.test/_api/claim?token=${token}`), ctx)).status, 404);
    assert.equal((await claimPost(post("/_api/claim", { token, password: "long-enough-pw" }), ctx)).status, 404);
    // the password really works
    const l = await login(post("/_api/auth/login_with_password", { email: "ngozi@x.com", password: "long-enough-pw" }), ctx);
    assert.equal(l.status, 200);
  });
  await test("claiming is refused when an account with that email already exists", async () => {
    fb.seed("invites/90", { id: 90, email: "taken@x.com", displayName: "Taken", token: "t".repeat(24), claimedUserId: null, claimedAt: null });
    fb.seed("users/70", { id: 70, email: "taken@x.com", emailLower: "taken@x.com", displayName: "T", role: "user", accountType: "worker" });
    const r = await claimPost(post("/_api/claim", { token: "t".repeat(24), password: "long-enough-pw" }), ctx);
    assert.equal(r.status, 409);
  });
  await test("owner setup: needs the key, works once, then refuses everyone", async () => {
    fb.seed("users/5", { id: 5, email: "owner@x.com", emailLower: "owner@x.com", displayName: "Owner", avatarUrl: null, role: "user", accountType: "worker", suspendedUntil: null, suspensionReason: null, removedAt: null });
    fb.seed("userSecrets/5", { passwordHash: await hash("owner-password", 4) });
    const c = cookieOf(await login(post("/_api/auth/login_with_password", { email: "owner@x.com", password: "owner-password" }), ctx));
    assert.equal((await setupPost(post("/_api/setup", { setupKey: "wrong" }, c), ctx)).status, 403);
    assert.equal(fb.read("users/5")!.role, "user");
    assert.equal((await setupPost(post("/_api/setup", { setupKey: "owner-key-123" }, c), ctx)).status, 200);
    assert.equal(fb.read("users/5")!.role, "admin");
    assert.equal((await setupPost(post("/_api/setup", { setupKey: "owner-key-123" }, c), ctx)).status, 409);
    assert.equal((await setupPost(post("/_api/setup", { setupKey: "owner-key-123" }), ctx)).status, 401);
  });
  console.log(`\n${passed} passed`);
};
run().catch((e) => { console.error("FAILED:", e); process.exit(1); });
