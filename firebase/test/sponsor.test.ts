import assert from "node:assert/strict";
import { makeCtx } from "../context";
import { postLedger, readWallet } from "../money";
import { adminSponsorships, mySponsorships, sponsorDecide, sponsorLogoSlot, sponsorRequest } from "../sponsor";
import { makeFakeFirebase } from "./fakeFirestore";

let passed = 0;
const test = async (name: string, fn: () => Promise<void>) => { await fn(); passed++; console.log(`  ok  ${name}`); };
const run = async () => {
  const fb = await makeFakeFirebase();
  const ctx = makeCtx({ ...fb.env, JWT_SECRET: "s".repeat(32) }, fb.fetchImpl);
  fb.seed("users/1", { id: 1, email: "Ada@x.com", emailLower: "ada@x.com", displayName: "Ada", role: "user", accountType: "worker", removedAt: null, suspendedUntil: null });
  fb.seed("users/2", { id: 2, email: "root@x.com", emailLower: "root@x.com", displayName: "Root", role: "admin", accountType: "worker", removedAt: null, suspendedUntil: null });
  const ada = { id: 1, role: "user" }, admin = { id: 2, role: "admin" };
  await postLedger(ctx.fs, [{ userId: 1, kind: "deposit", amountKobo: 50_000_000 }]);
  console.log("sponsor");
  const req = { sponsorName: "Acme", title: "Maths Cup", description: "d", amountNaira: 100_000 };
  await test("request holds the money; reject returns it once", async () => {
    await assert.rejects(sponsorRequest(ctx, admin, req), /Admins/);
    await assert.rejects(sponsorRequest(ctx, ada, { ...req, logoKey: "sponsors/9/x.jpg" }), /Invalid picture/);
    await sponsorRequest(ctx, ada, req);
    assert.equal((await readWallet(ctx.fs, 1)).balanceKobo, 40_000_000);
    assert.equal((await mySponsorships(ctx, ada)).items[0].status, "pending");
    assert.equal((await adminSponsorships(ctx)).items[0].memberName, "Ada");
    await sponsorDecide(ctx, admin, { action: "reject", sponsorshipId: 1, note: "no" });
    assert.equal((await readWallet(ctx.fs, 1)).balanceKobo, 50_000_000);
    await assert.rejects(sponsorDecide(ctx, admin, { action: "reject", sponsorshipId: 1, note: "" }), /already been decided/);
    assert.equal((await readWallet(ctx.fs, 1)).balanceKobo, 50_000_000);
  });
  await test("approve creates a free sponsored competition holding the fund", async () => {
    await sponsorRequest(ctx, ada, req);
    await sponsorDecide(ctx, admin, { action: "approve", sponsorshipId: 2, title: "Maths Cup 2" });
    const s = (await mySponsorships(ctx, ada)).items.find((i) => i.id === 2)!;
    assert.equal(s.status, "approved");
    const c = fb.read(`quizCompetitions/${s.competitionId}`) as any;
    assert.equal(c.sponsored, true); assert.equal(c.entryFeeKobo, 0); assert.equal(c.totalCollectedKobo, 10_000_000); assert.equal(c.title, "Maths Cup 2"); assert.equal(c.sponsorId, 1);
    assert.equal((await readWallet(ctx.fs, 1)).balanceKobo, 40_000_000);
  });
  await test("limits: 3 waiting at most, funds needed, admin can create for a member by email", async () => {
    for (let i = 0; i < 3; i++) await sponsorRequest(ctx, ada, req);
    await assert.rejects(sponsorRequest(ctx, ada, req), /3 sponsorships/);
    await assert.rejects(sponsorDecide(ctx, admin, { action: "create", sponsorEmail: "nobody@x.com", sponsorName: "A", title: "Tttt", description: "", amountNaira: 100_000 }), /No member/);
    await assert.rejects(sponsorDecide(ctx, admin, { action: "create", sponsorEmail: "root@x.com", sponsorName: "A", title: "Tttt", description: "", amountNaira: 100_000 }), /not an admin/);
    await assert.rejects(sponsorDecide(ctx, admin, { action: "create", sponsorEmail: "ADA@x.com", sponsorName: "Acme", title: "Big", description: "", amountNaira: 10_000_000 }), /Insufficient/);
    const before = (await readWallet(ctx.fs, 1)).balanceKobo;
    await sponsorDecide(ctx, admin, { action: "create", sponsorEmail: "ADA@x.com", sponsorName: "Acme", title: "Small", description: "", amountNaira: 100_000 });
    assert.equal((await readWallet(ctx.fs, 1)).balanceKobo, before - 10_000_000);
    assert.equal((await adminSponsorships(ctx)).items[0].status, "pending"); // waiting ones first
  });
  await test("logo slot is in the member's own folder", async () => {
    const r = await sponsorLogoSlot({ ...ctx, env: { ...ctx.env, FILES: {} as never } }, ada, 1000);
    assert.match(r.photoKey, /^sponsors\/1\/.+\.jpg$/);
  });
};
run().then(() => console.log(`\n${passed} passed`)).catch((e) => { console.error(e); process.exit(1); });
