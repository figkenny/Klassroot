import assert from "node:assert/strict";
import { makeCtx } from "../context";
import { makeResetLink, memberDetail, memberList, moneyUser, moneyUsers, setMemberStatus } from "../adminMembers";
import { postLedger } from "../money";
import { makeFakeFirebase } from "./fakeFirestore";

let passed = 0;
const test = async (name: string, fn: () => Promise<void>) => { await fn(); passed++; console.log(`  ok  ${name}`); };
const run = async () => {
  const fb = await makeFakeFirebase();
  const ctx = makeCtx({ ...fb.env, JWT_SECRET: "s".repeat(32) }, fb.fetchImpl);
  const u = (id: number, name: string, extra: Record<string, unknown> = {}) => fb.seed(`users/${id}`, { id, email: `${name}@x.com`, emailLower: `${name}@x.com`, displayName: name, avatarUrl: null, role: "user", accountType: "worker", suspendedUntil: null, suspensionReason: null, removedAt: null, createdAt: new Date(2026, 0, id), ...extra });
  u(1, "ada"); u(2, "bola", { accountType: "employer" }); u(3, "boss", { role: "admin" }); u(4, "chi");
  fb.seed("tutorApplications/4", { userId: 4, status: "approved" });
  await postLedger(ctx.fs, [{ userId: 1, kind: "deposit", amountKobo: 500_000 }, { userId: 1, kind: "classroom_payment", amountKobo: -100_000, note: "Maths class" }, { userId: 4, kind: "classroom_earning", amountKobo: 90_000 }]);
  const admin = { id: 3 };
  const future = new Date(Date.now() + 5 * 86_400_000).toISOString();
  console.log("admin members");
  await test("list: newest first, tab counts, search and filters", async () => {
    const all = await memberList(ctx, { q: "", filter: "all", page: 1 });
    assert.deepEqual(all.items.map((x) => x.name), ["chi", "boss", "bola", "ada"]);
    assert.deepEqual(all.counts, { all: 4, worker: 2, employer: 1, admin: 1, tutor: 1, agent: 0 });
    assert.equal(all.items[3].balanceKobo, 400_000);
    assert.deepEqual((await memberList(ctx, { q: "BOL", filter: "all", page: 1 })).items.map((x) => x.name), ["bola"]);
    assert.deepEqual((await memberList(ctx, { q: "", filter: "worker", page: 1 })).items.map((x) => x.name), ["chi", "ada"]);
    assert.deepEqual((await memberList(ctx, { q: "", filter: "tutor", page: 1 })).items.map((x) => x.name), ["chi"]);
    assert.equal((await memberList(ctx, { q: "zzz", filter: "all", page: 1 })).total, 0);
  });
  await test("detail shows money, activity and recent entries", async () => {
    const d = await memberDetail(ctx, 1);
    assert.equal(d.money.balanceKobo, 400_000); assert.equal(d.money.depositedKobo, 500_000);
    assert.equal(d.recent.length, 2); assert.equal(d.status.state, "active");
    assert.equal((await memberDetail(ctx, 4)).flags.isTutor, true);
    await assert.rejects(memberDetail(ctx, 99), /not found/);
  });
  await test("suspend signs them out, lift restores, admins and yourself are protected", async () => {
    fb.seed("sessions/s1", { userId: 1, createdAt: new Date(), lastAccessed: new Date(), expiresAt: new Date(Date.now() + 1e9) });
    await assert.rejects(setMemberStatus(ctx, admin, { action: "suspend", userId: 3, until: future, reason: "test" }), /yourself|own account/);
    await assert.rejects(setMemberStatus(ctx, { id: 4 }, { action: "suspend", userId: 3, until: future, reason: "test" }), /Admin accounts/);
    await assert.rejects(setMemberStatus(ctx, admin, { action: "suspend", userId: 1, until: new Date(Date.now() - 1000).toISOString(), reason: "test" }), /future/);
    await setMemberStatus(ctx, admin, { action: "suspend", userId: 1, until: future, reason: "Cheating" });
    assert.equal(fb.has("sessions/s1"), false);
    assert.equal((await memberDetail(ctx, 1)).status.state, "suspended");
    await assert.rejects(setMemberStatus(ctx, admin, { action: "lift", userId: 4 }), /isn't suspended/);
    await setMemberStatus(ctx, admin, { action: "lift", userId: 1 });
    assert.equal((await memberDetail(ctx, 1)).status.state, "active");
  });
  await test("removal: needs the typed email, no waiting withdrawal or paid upcoming class; wipes the name", async () => {
    await assert.rejects(setMemberStatus(ctx, admin, { action: "remove", userId: 4, reason: "Fraud", confirmEmail: "wrong@x.com" }), /doesn't match/);
    fb.seed("withdrawals/1", { id: 1, userId: 4, amountKobo: 1000, status: "pending" });
    await assert.rejects(setMemberStatus(ctx, admin, { action: "remove", userId: 4, reason: "Fraud", confirmEmail: "chi@x.com" }), /withdrawal waiting/);
    fb.docs.delete("withdrawals/1");
    fb.seed("classrooms/7", { id: 7, tutorId: 4, status: "published", startsAt: new Date(Date.now() + 86_400_000), durationMinutes: 60 });
    fb.seed("classEnrollments/7_1", { id: 1, classroomId: 7, studentId: 1, priceKobo: 100, createdAt: new Date() });
    await assert.rejects(setMemberStatus(ctx, admin, { action: "remove", userId: 4, reason: "Fraud", confirmEmail: "chi@x.com" }), /1 upcoming class/);
    fb.docs.delete("classEnrollments/7_1");
    await setMemberStatus(ctx, admin, { action: "remove", userId: 4, reason: "Fraud", confirmEmail: "CHI@x.com" });
    const d = await memberDetail(ctx, 4);
    assert.equal(d.name, "Removed user"); assert.equal(d.status.state, "removed");
    assert.equal(fb.read("classrooms/7")!.status, "closed");
    await assert.rejects(setMemberStatus(ctx, admin, { action: "lift", userId: 4 }), /already been removed/);
  });
  await test("reset link works once and replaces older ones; not for admins", async () => {
    const req = new Request("https://klassroot.com/_api/admin/user_reset_link", { method: "POST" });
    const a = await makeResetLink(ctx, admin, 1, req);
    assert.match(a.link, /\/reset-password\?token=[0-9a-f]{64}$/);
    const b = await makeResetLink(ctx, admin, 1, req);
    assert.notEqual(a.link, b.link);
    const open = [...fb.docs.keys()].filter((k) => k.startsWith("passwordResets/")).filter((k) => fb.read(k)!.usedAt === null);
    assert.equal(open.length, 1);
    await assert.rejects(makeResetLink(ctx, admin, 3, req), /admin account/);
  });
  await test("money per member: totals by kind, entries with the reason, and the ranked list", async () => {
    const m = await moneyUser(ctx, 1);
    assert.deepEqual(m.byKind, [{ kind: "classroom_payment", totalKobo: -100_000 }]);
    assert.equal(m.entries[0].note, "Maths class");
    const l = await moneyUsers(ctx, {});
    assert.deepEqual(l.users.map((x) => [x.name, x.incomeKobo, x.spentKobo]), [["ada", 0, 100_000], ["Removed user", 90_000, 0]]);
    assert.equal((await moneyUsers(ctx, { q: "chi" })).users.length, 1);
  });
  console.log(`\n${passed} passed`);
};
run().catch((e) => { console.error("FAILED:", e); process.exit(1); });
