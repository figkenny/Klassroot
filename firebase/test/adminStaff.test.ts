import assert from "node:assert/strict";
import { makeCtx } from "../context";
import { addAgent, addFinanceMember, auditList, inviteSetting, kpAdminOverview, listAgents, listAliases, listFinanceTeam, recruitSetting, removeAgent, removeFinanceMember, setAlias, setInviteSetting, setKpPool, setKpRateAdmin, setRecruitSetting, setReferralReward } from "../adminStaff";
import { createTicket } from "../support";
import { makeFakeFirebase } from "./fakeFirestore";

let passed = 0;
const test = async (name: string, fn: () => Promise<void>) => { await fn(); passed++; console.log(`  ok  ${name}`); };
const run = async () => {
  const fb = await makeFakeFirebase();
  const ctx = makeCtx({ ...fb.env, JWT_SECRET: "s".repeat(32) }, fb.fetchImpl);
  const u = (id: number, name: string, extra: Record<string, unknown> = {}) => fb.seed(`users/${id}`, { id, email: `${name}@x.com`, emailLower: `${name}@x.com`, displayName: name, avatarUrl: null, role: "user", accountType: "worker", suspendedUntil: null, removedAt: null, ...extra });
  u(1, "ada"); u(2, "bola"); u(3, "boss", { role: "admin" }); u(4, "chi");
  const admin = { id: 3 };
  console.log("admin staff");
  await test("support team: add, no duplicates, no admins; removing hands complaints on", async () => {
    await assert.rejects(addAgent(ctx, admin, "nobody@x.com"), /No member/);
    await assert.rejects(addAgent(ctx, admin, "boss@x.com"), /Admins already/);
    assert.equal((await addAgent(ctx, admin, "ada@x.com")).name, "ada");
    await assert.rejects(addAgent(ctx, admin, "ada@x.com"), /already on the support team/);
    await addAgent(ctx, admin, "bola@x.com");
    const t = await createTicket(ctx, { id: 4, displayName: "chi", email: "chi@x.com", role: "user" }, { kind: "support", category: "payment", subject: "Help", message: "My deposit is missing." });
    const owner = fb.read(`supportTickets/${t.id}`)!.assignedTo as number;
    const other = owner === 1 ? 2 : 1;
    assert.equal((await listAgents(ctx)).items.find((a) => a.userId === owner)!.open, 1);
    assert.equal((await removeAgent(ctx, admin, owner)).reassigned, 1);
    assert.equal(fb.read(`supportTickets/${t.id}`)!.assignedTo, other);
    await assert.rejects(removeAgent(ctx, admin, owner), /isn't on the support team/);
  });
  await test("finance team: one head at a time, roles change, removal", async () => {
    await addFinanceMember(ctx, admin, { email: "ada@x.com", role: "head" });
    await addFinanceMember(ctx, admin, { email: "bola@x.com", role: "head" });
    const team = (await listFinanceTeam(ctx)).items;
    assert.deepEqual(team.map((t) => [t.name, t.role]), [["bola", "head"], ["ada", "member"]]);
    await removeFinanceMember(ctx, admin, 2);
    await assert.rejects(removeFinanceMember(ctx, admin, 2), /isn't in the Finance/);
  });
  await test("private identities: set, list, change the alias, remove", async () => {
    await setAlias(ctx, admin, { email: "ada@x.com", alias: "Coach Sam" });
    await setAlias(ctx, admin, { email: "ada@x.com", alias: "Coach Sammy" });
    const l = (await listAliases(ctx)).items;
    assert.deepEqual(l.map((x) => [x.name, x.alias, x.isAgent, x.isFinance]), [["ada", "Coach Sammy", fb.has("supportAgents/1"), true]]);
    await assert.rejects(setAlias(ctx, admin, { email: "boss@x.com", alias: "X" }), /already appear as Klassroot/);
    await setAlias(ctx, admin, { email: "ada@x.com", alias: null });
    assert.equal((await listAliases(ctx)).items.length, 0);
  });
  await test("settings are saved and every change is written to the audit log", async () => {
    await setInviteSetting(ctx, admin, 5); assert.equal((await inviteSetting(ctx)).percent, 5);
    await setRecruitSetting(ctx, admin, 2); assert.equal((await recruitSetting(ctx)).percent, 2);
    await setReferralReward(ctx, admin, 50_000);
    await setKpPool(ctx, admin, 100_000); await setKpRateAdmin(ctx, admin, 1600);
    const log = (await auditList(ctx)).items;
    assert.ok(log.length >= 8); assert.ok(log.some((x) => x.action === "settings.referral_reward" && x.detail === "from 0 to 50000 kobo"));
    assert.equal(log[0].actorName === null || typeof log[0].actorName === "string", true);
  });
  await test("points overview: supply, holders and class discounts", async () => {
    fb.seed("classEnrollments/1_1", { id: 1, classroomId: 1, studentId: 1, priceKobo: 100_000, kpUsed: 2000, createdAt: new Date() });
    fb.seed("classEnrollments/1_2", { id: 2, classroomId: 1, studentId: 2, priceKobo: 100_000, kpUsed: 0, createdAt: new Date() });
    fb.seed("kpLedger/a", { userId: 1, kind: "earn", amount: 500, createdAt: new Date() });
    fb.seed("kpLedger/b", { userId: 2, kind: "earn", amount: 300, createdAt: new Date() });
    fb.seed("kpLedger/c", { userId: 2, kind: "spend", amount: -300, createdAt: new Date() });
    const o = await kpAdminOverview(ctx);
    assert.equal(o.holders, 1); assert.equal(o.inCirculation, 500);
    assert.deepEqual(o.discounts, { todayKobo: 2000, monthKobo: 2000, allKobo: 2000, classesAll: 1, classesAllPaid: 2 });
    assert.equal(o.ngnPerUsd, 1600); assert.equal(o.basePool, 100_000);
  });
  console.log(`\n${passed} passed`);
};
run().catch((e) => { console.error("FAILED:", e); process.exit(1); });
