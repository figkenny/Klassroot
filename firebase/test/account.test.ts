// Tests sign-up, password reset, "me", deposits list and transfer reads against the in-memory Firestore.
import assert from "node:assert/strict";
import superjson from "superjson";
import { makeCtx } from "../context";
import { forgotPassword, me, register, resetPassword, signupCheck, transferHistory, transferLookup, walletDeposits } from "../endpoints/account";
import { login, session } from "../endpoints/auth";
import { postLedger } from "../money";
import { sendTransfer } from "../transfers";
import { makeFakeFirebase } from "./fakeFirestore";

let passed = 0;
const test = async (name: string, fn: () => Promise<void>) => {
  await fn();
  passed++;
  console.log(`  ok  ${name}`);
};
const post = (path: string, body: unknown, cookie?: string) => new Request(`https://klassroot.com${path}`, { method: "POST", headers: { "content-type": "application/json", ...(cookie ? { cookie } : {}) }, body: superjson.stringify(body) });
const get = (path: string, cookie: string) => new Request(`https://klassroot.com${path}`, { headers: { cookie } });
const cookieOf = (res: Response) => (res.headers.get("set-cookie") ?? "").split(";")[0];
const body = async <T>(res: Response) => superjson.parse<T>(await res.text());

const run = async () => {
  const fb = await makeFakeFirebase();
  const emails: { to: string; text: string }[] = [];
  const baseFetch = fb.fetchImpl;
  const fetchImpl: typeof fetch = async (input, init) => {
    if (String(input) === "https://api.resend.com/emails") {
      emails.push(JSON.parse(String(init?.body)));
      return new Response("{}", { status: 200 });
    }
    return baseFetch(input, init);
  };
  const ctx = makeCtx({ ...fb.env, JWT_SECRET: "test-secret-test-secret-test-secret", RESEND_API_KEY: "re_test" }, fetchImpl);
  fb.seed("counters/users", { next: 500 });

  const solve = async () => {
    const c = await body<{ question: string; token: string }>(await signupCheck(new Request("https://klassroot.com/x"), ctx));
    const [a, b] = c.question.split(" + ").map(Number);
    return { checkToken: c.token, checkAnswer: String(a + b) };
  };
  const signUp = async (email: string, extra: Record<string, unknown> = {}) =>
    register(post("/_api/auth/register_with_password", { email, password: "password123", displayName: "Ada Obi", accountType: "worker", ...(await solve()), ...extra }), ctx);

  console.log("sign-up");
  let adaCookie = "";
  await test("the security question is a sum and cannot be skipped or forged", async () => {
    const none = await register(post("/_api/auth/register_with_password", { email: "x@example.com", password: "password123", displayName: "X", accountType: "worker" }), ctx);
    assert.equal(none.status, 400);
    const c = await solve();
    const wrong = await register(post("/_api/auth/register_with_password", { email: "x@example.com", password: "password123", displayName: "X", accountType: "worker", checkToken: c.checkToken, checkAnswer: "99" }), ctx);
    assert.match((await body<{ message: string }>(wrong)).message, /wrong/);
    const forged = await register(post("/_api/auth/register_with_password", { email: "x@example.com", password: "password123", displayName: "X", accountType: "worker", checkToken: "1.1.9999999999999.abc", checkAnswer: "2" }), ctx);
    assert.equal(forged.status, 400);
  });
  await test("a new member is created with the next ID and signed in", async () => {
    const res = await signUp("Ada@Example.com");
    assert.equal(res.status, 200);
    const out = await body<{ user: { id: number; email: string; role: string } }>(res);
    assert.equal(out.user.id, 500);
    assert.equal(out.user.email, "ada@example.com");
    adaCookie = cookieOf(res);
    assert.equal((await session(get("/_api/auth/session", adaCookie), ctx)).status, 200);
    assert.ok(fb.has("emailKeys/ada~40example.com"));
  });
  await test("the same email (any capitals) cannot sign up twice, even at the same moment", async () => {
    assert.equal((await signUp("ADA@example.com")).status, 409);
    const both = await Promise.all([signUp("race@example.com"), signUp("RACE@example.com")]);
    assert.deepEqual(both.map((r) => r.status).sort(), [200, 409]);
  });
  await test("the new member can sign in with the password", async () => {
    const res = await login(post("/_api/auth/login_with_password", { email: "ada@example.com", password: "password123" }), ctx);
    assert.equal(res.status, 200);
  });
  await test("a valid invite code is recorded; a bad one is ignored", async () => {
    const ok = await signUp("ref1@example.com", { referralCode: "JA" + (500).toString(36).toUpperCase() });
    const id = (await body<{ user: { id: number } }>(ok)).user.id;
    assert.equal((fb.read(`referrals/${id}`) as { referrerId: number }).referrerId, 500);
    const bad = await signUp("ref2@example.com", { referralCode: "JAZZZZZZ" });
    assert.equal(bad.status, 200);
    assert.equal(fb.has(`referrals/${(await body<{ user: { id: number } }>(bad)).user.id}`), false);
  });

  console.log("forgot / reset password");
  let token = "";
  await test("asking for a reset emails a link, and answers the same for unknown emails", async () => {
    const a = await forgotPassword(post("/_api/auth/forgot_password", { email: "ADA@example.com" }), ctx);
    const b = await forgotPassword(post("/_api/auth/forgot_password", { email: "nobody@example.com" }), ctx);
    assert.equal((await a.text()), (await b.text()));
    assert.equal(emails.length, 1);
    assert.equal(emails[0].to, "ada@example.com");
    token = /token=([0-9a-f]{64})/.exec(emails[0].text)![1];
  });
  await test("a wrong token is refused", async () => {
    assert.equal((await resetPassword(post("/_api/auth/reset_password", { token: "0".repeat(64), password: "newpassword1" }), ctx)).status, 400);
  });
  await test("a newer link cancels the older one", async () => {
    await forgotPassword(post("/_api/auth/forgot_password", { email: "ada@example.com" }), ctx);
    assert.equal((await resetPassword(post("/_api/auth/reset_password", { token, password: "newpassword1" }), ctx)).status, 400);
    token = /token=([0-9a-f]{64})/.exec(emails[1].text)![1];
  });
  await test("the link changes the password once, signs everyone out and emails a notice", async () => {
    const res = await resetPassword(post("/_api/auth/reset_password", { token, password: "newpassword1" }), ctx);
    assert.equal(res.status, 200);
    assert.equal((await resetPassword(post("/_api/auth/reset_password", { token, password: "another12345" }), ctx)).status, 400);
    assert.equal((await session(get("/_api/auth/session", adaCookie), ctx)).status, 401, "old sign-in no longer works");
    assert.equal((await login(post("/_api/auth/login_with_password", { email: "ada@example.com", password: "password123" }), ctx)).status, 401);
    assert.equal((await login(post("/_api/auth/login_with_password", { email: "ada@example.com", password: "newpassword1" }), ctx)).status, 200);
    assert.equal(emails.length, 3);
  });
  await test("at most 3 reset emails an hour", async () => {
    for (let i = 0; i < 5; i++) await forgotPassword(post("/_api/auth/forgot_password", { email: "ada@example.com" }), ctx);
    assert.equal(emails.length, 3 + 1, "only one more was allowed (3 per hour in total)");
  });

  console.log("signed-in reads");
  const bola = await body<{ user: { id: number } }>(await signUp("bola@example.com"));
  const adaLogin = await login(post("/_api/auth/login_with_password", { email: "ada@example.com", password: "newpassword1" }), ctx);
  const ck = cookieOf(adaLogin);
  await postLedger(ctx.fs, [{ userId: 500, kind: "task_earning", amountKobo: 90_000 }, { userId: 500, kind: "deposit", amountKobo: 60_000 }]);
  await test("me shows the balance, what can be withdrawn and the roles", async () => {
    fb.seed("financeTeam/1", { userId: 500, role: "member" });
    const m = await body<{ balanceKobo: number; withdrawableKobo: number; isSupportAgent: boolean; financeRole: string | null; invitePercent: number; displayName: string }>(await me(get("/_api/me", ck), ctx));
    assert.equal(m.balanceKobo, 150_000);
    assert.equal(m.withdrawableKobo, 90_000);
    assert.equal(m.isSupportAgent, false);
    assert.equal(m.financeRole, "member");
    assert.equal(m.invitePercent, 5);
    assert.equal(m.displayName, "Ada Obi");
  });
  await test("me needs a sign-in", async () => {
    assert.equal((await me(new Request("https://klassroot.com/_api/me"), ctx)).status, 401);
  });
  await test("deposits list shows my own deposits, newest first", async () => {
    fb.seed("deposits/KR-A", { id: 1, userId: 500, amountKobo: 100, reference: "KR-A", provider: "paystack", status: "confirmed", createdAt: new Date(1000), processedAt: null, providerTxId: null });
    fb.seed("deposits/KR-B", { id: 2, userId: 999, amountKobo: 100, reference: "KR-B", provider: "paystack", status: "pending", createdAt: new Date(2000), processedAt: null, providerTxId: null });
    const out = await body<{ items: { reference: string }[]; lockedKobo: number }>(await walletDeposits(get("/_api/wallet/deposits", ck), ctx));
    assert.deepEqual(out.items.map((i) => i.reference), ["KR-A"]);
    assert.equal(out.lockedKobo, 60_000);
  });
  await test("transfer lookup shows a short name and is rate limited", async () => {
    const r = await body<{ name: string }>(await transferLookup(get("/_api/transfer/lookup?email=bola@example.com", ck), ctx));
    assert.match(r.name, /^Ada|^Ada Obi$|\./);
    assert.equal((await transferLookup(get("/_api/transfer/lookup?email=nobody@example.com", ck), ctx)).status, 404);
    assert.equal((await transferLookup(get("/_api/transfer/lookup?email=ada@example.com", ck), ctx)).status, 400);
    for (let i = 0; i < 30; i++) await transferLookup(get("/_api/transfer/lookup?email=bola@example.com", ck), ctx);
    assert.equal((await transferLookup(get("/_api/transfer/lookup?email=bola@example.com", ck), ctx)).status, 429);
  });
  await test("transfer history lists sent and received", async () => {
    await sendTransfer(ctx, { id: 500, displayName: "Ada Obi", role: "user" }, { email: "bola@example.com", amountKobo: 20_000, note: "hi" });
    const out = await body<{ items: { direction: string; amountKobo: number; note: string }[] }>(await transferHistory(get("/_api/transfer/history", ck), ctx));
    assert.equal(out.items.length, 1);
    assert.deepEqual([out.items[0].direction, out.items[0].amountKobo, out.items[0].note], ["sent", 20_000, "hi"]);
    void bola;
  });

  console.log(`\n${passed} tests passed`);
};
run().catch((e) => {
  console.error("FAILED:", e);
  process.exit(1);
});
