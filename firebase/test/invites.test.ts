import assert from "node:assert/strict";
import { makeCtx } from "../context";
import { enrollInClass } from "../enrollment";
import { getInviteBps, myInviteEarnings, recordTouch, settleAndNotify } from "../invites";
import { postLedger, readWallet, reconcileWallet } from "../money";
import { refundEnrollment } from "../refunds";
import { makeFakeFirebase } from "./fakeFirestore";

let passed = 0;
const test = async (name: string, fn: () => Promise<void>) => { await fn(); passed++; console.log(`  ok  ${name}`); };
const run = async () => {
  const fb = await makeFakeFirebase();
  const ctx = makeCtx({ ...fb.env, JWT_SECRET: "x".repeat(32) }, fb.fetchImpl);
  const u = (id: number, name: string) => fb.seed(`users/${id}`, { id, email: `${name}@x.com`, emailLower: `${name}@x.com`, displayName: name, avatarUrl: null, role: "user", accountType: "worker", suspendedUntil: null, suspensionReason: null, removedAt: null });
  u(1, "inviter"); u(2, "student"); u(3, "tutor");
  const future = new Date(Date.now() + 5 * 86_400_000);
  fb.seed("classrooms/10", { id: 10, tutorId: 3, title: "Maths", priceKobo: 100_000, capacity: 0, status: "published", enrollUntil: future, startsAt: future, enrolledCount: 0 });
  await postLedger(ctx.fs, [{ userId: 2, kind: "deposit", amountKobo: 500_000 }]);
  const code = "JA1"; // account 1
  const bal = async (id: number) => (await readWallet(ctx.fs, id)).balanceKobo;

  console.log("invites");
  await test("the default commission is 5% and the preview rules refuse own links", async () => {
    assert.equal(await getInviteBps(ctx), 500);
    assert.equal((await recordTouch(ctx, 1, { code, kind: "class", targetId: 10 })).recorded, false);
    assert.equal((await recordTouch(ctx, 2, { code: "nonsense", kind: "class", targetId: 10 })).recorded, false);
  });
  await test("opening an invite then paying earns the inviter once, however often settle runs", async () => {
    assert.equal((await recordTouch(ctx, 2, { code, kind: "class", targetId: 10 })).recorded, true);
    await recordTouch(ctx, 2, { code, kind: "class", targetId: 10 });
    assert.equal([...fb.docs.keys()].filter((k) => k.startsWith("inviteTouches/")).length, 1, "the same touch is not stored twice");
    await enrollInClass(ctx, { id: 2, displayName: "student", role: "user" }, { classId: 10 });
    assert.deepEqual(await settleAndNotify(ctx, 2), { paid: 1 });
    assert.deepEqual(await settleAndNotify(ctx, 2), { paid: 0 });
    assert.equal(await bal(1), 5_000);
    const mine = await myInviteEarnings(ctx, 1);
    assert.deepEqual([mine.count, mine.totalKobo, mine.items[0].inviteeName], [1, 5_000, "student"]);
  });
  await test("a refund takes the commission back", async () => {
    await ctx.fs.transaction((tx) => refundEnrollment(tx, "class", 10, 2));
    const mine = await myInviteEarnings(ctx, 1);
    assert.equal(mine.count, 0);
    assert.equal(mine.items[0].status, "reversed");
    assert.equal(await bal(1), 0);
  });
  await test("everything still adds up", async () => {
    for (const id of [1, 2, 3]) assert.ok((await reconcileWallet(ctx.fs, id)).ok, `wallet ${id}`);
  });
  console.log(`\n${passed} tests passed`);
};
run().catch((e) => { console.error("FAILED:", e); process.exit(1); });
