import assert from "node:assert/strict";
import { makeCtx, type R2Like } from "../context";
import { actOnService, createService, listNews, listNotifications, listServices, markNotificationsRead } from "../misc";
import { avatarRemove, avatarSave, myProfile, publicProfile, updateProfile } from "../profile";
import { notify } from "../notify";
import { postLedger } from "../money";
import { makeFakeFirebase } from "./fakeFirestore";

let passed = 0;
const test = async (name: string, fn: () => Promise<void>) => { await fn(); passed++; console.log(`  ok  ${name}`); };
const run = async () => {
  const fb = await makeFakeFirebase();
  const files = new Map<string, { data: ArrayBuffer; ct?: string }>();
  const FILES: R2Like = {
    put: async (k, v, o) => void files.set(k, { data: v as ArrayBuffer, ct: o?.httpMetadata?.contentType }),
    head: async (k) => (files.has(k) ? { size: files.get(k)!.data.byteLength } : null),
    delete: async (k) => void files.delete(k),
    get: async (k, o) => { const f = files.get(k); if (!f) return null; const bytes = new Uint8Array(f.data).slice(o?.range?.offset ?? 0, o?.range ? (o.range.offset + (o.range.length ?? f.data.byteLength)) : undefined); return { body: new Response(bytes).body, size: f.data.byteLength, httpMetadata: { contentType: f.ct } }; },
  };
  const ctx = makeCtx({ ...fb.env, JWT_SECRET: "s".repeat(32), FILES }, fb.fetchImpl);
  const u = (id: number, name: string, extra: Record<string, unknown> = {}) => fb.seed(`users/${id}`, { id, email: `${name}@x.com`, emailLower: `${name}@x.com`, displayName: name, avatarUrl: null, role: "user", accountType: "worker", suspendedUntil: null, removedAt: null, createdAt: new Date("2026-01-01"), ...extra });
  u(1, "ada"); u(2, "bola"); u(3, "boss", { role: "admin" });
  await postLedger(ctx.fs, [{ userId: 1, kind: "deposit", amountKobo: 1_000_000 }]);
  const mk = (id: number, name: string, role = "user") => ({ id, displayName: name, email: `${name}@x.com`, role, accountType: "worker" });
  const ada = mk(1, "ada"), bola = mk(2, "bola"), boss = mk(3, "boss", "admin");
  console.log("member features");
  await test("notifications page newest first, count unread, mark read", async () => {
    for (let i = 0; i < 23; i++) await notify(ctx, 1, { type: "x", title: `n${i}` });
    const p1 = await listNotifications(ctx, ada, {});
    assert.equal(p1.items.length, 20); assert.equal(p1.unread, 23); assert.equal(p1.hasMore, true);
    assert.ok(p1.items[0].id >= p1.items[1].id);
    const p2 = await listNotifications(ctx, ada, { before: p1.items[19].id });
    assert.equal(p2.items.length, 3); assert.equal(p2.hasMore, false);
    await markNotificationsRead(ctx, ada, { id: p1.items[0].id });
    assert.equal((await listNotifications(ctx, ada, {})).unread, 22);
    await markNotificationsRead(ctx, ada, { all: true });
    assert.equal((await listNotifications(ctx, ada, {})).unread, 0);
    assert.equal((await listNotifications(ctx, bola, {})).items.length, 0);
  });
  await test("news: published and pinned first; scheduled ones hidden", async () => {
    const n = (id: number, extra: Record<string, unknown>) => fb.seed(`newsPosts/${id}`, { id, title: `t${id}`, body: "b", category: "news", pinned: false, published: true, publishedAt: new Date(Date.now() - 1000), imageUrl: null, videoUrl: null, ...extra });
    n(1, {}); n(2, { pinned: true }); n(3, { published: false }); n(4, { publishedAt: new Date(Date.now() + 86_400_000) }); n(5, {});
    const l = await listNews(ctx, { limit: 10 });
    assert.deepEqual(l.items.map((x) => x.id), [2, 5, 1]);
    assert.deepEqual((await listNews(ctx, { before: 5, limit: 10 })).items.map((x) => x.id), [1]);
  });
  await test("services: post, browse, search, pause; hiring holds money as a job", async () => {
    const input = { title: "Logo design", description: "d".repeat(40), category: "Design", priceKobo: 100_000, deliveryHours: 48 };
    const s = await createService(ctx, bola, input);
    const l = await listServices(ctx, ada, {});
    assert.equal(l.services[0].providerName, "bola"); assert.equal(l.services[0].isMine, false);
    assert.equal((await listServices(ctx, ada, { q: "zzz" })).services.length, 0);
    await assert.rejects(actOnService(ctx, bola, { serviceId: s.id, action: "hire" }), /own service/);
    await assert.rejects(actOnService(ctx, ada, { serviceId: s.id, action: "pause" }), /isn't your service/);
    const r = await actOnService(ctx, ada, { serviceId: s.id, action: "hire" });
    assert.ok(r.jobId > 0);
    const job = fb.docs.get(`jobs/${r.jobId}`);
    assert.ok(job, "job created");
    const w = await ctx.fs.get<{ balanceKobo: number }>("wallets/1");
    assert.equal(w!.data.balanceKobo, 900_000);
    await actOnService(ctx, bola, { serviceId: s.id, action: "pause" });
    assert.equal((await listServices(ctx, ada, {})).services.length, 0);
    assert.equal((await listServices(ctx, bola, { scope: "mine" })).services.length, 1);
    await assert.rejects(actOnService(ctx, ada, { serviceId: s.id, action: "hire" }), /paused/);
    await createService(ctx, bola, input); // still within limit
    const poor = mk(2, "bola");
    const s2 = await createService(ctx, ada, { ...input, priceKobo: 5_000_000 });
    await assert.rejects(actOnService(ctx, poor, { serviceId: s2.id, action: "hire" }), /Insufficient/);
  });
  const profileBody = { displayName: "Ada Obi", username: "ada_o", phone: "08012345678", state: "Lagos", location: "Ikeja", bio: "hi", occupation: "Tutor", experience: "", skills: "Maths", languages: "English", showLocation: false, showSkills: true, showPhone: false };
  await test("profile: usernames are unique and can change; privacy switches are respected", async () => {
    await updateProfile(ctx, ada, profileBody);
    await assert.rejects(updateProfile(ctx, bola, { ...profileBody, displayName: "Bola", username: "ada_o" }), /already taken/);
    await updateProfile(ctx, ada, { ...profileBody, username: "ada2" });
    await updateProfile(ctx, bola, { ...profileBody, displayName: "Bola", username: "ada_o" }); // freed
    const me = await myProfile(ctx, ada);
    assert.equal(me.displayName, "Ada Obi"); assert.equal(me.username, "ada2"); assert.equal(me.phone, "08012345678");
    const pub = await publicProfile(ctx, bola, 1);
    assert.equal(pub.location, null); assert.equal(pub.phone, null); assert.equal(pub.skills, "Maths");
    assert.equal(pub.stats.reviewCount, 0); assert.equal(pub.stats.rating, null);
    await assert.rejects(publicProfile(ctx, bola, 99), /not found/);
  });
  await test("reviews and stats show on the public profile", async () => {
    fb.seed("reviews/1", { id: 1, reviewerId: 2, revieweeId: 1, rating: 5, comment: "great", createdAt: new Date() });
    fb.seed("reviews/2", { id: 2, reviewerId: 3, revieweeId: 1, rating: 4, comment: "good", createdAt: new Date() });
    const pub = await publicProfile(ctx, bola, 1);
    assert.equal(pub.stats.rating, 4.5); assert.equal(pub.reviews.length, 2); assert.equal(pub.reviews[0].comment, "good");
    fb.seed("kpCredibility/1", { userId: 1, points: 6000 });
    assert.equal((await publicProfile(ctx, bola, 1)).credibilityLevel, "Bronze");
  });
  await test("avatar: only your own real JPEG; removable", async () => {
    await assert.rejects(avatarSave(ctx, ada, "avatars/2/x.jpg"), /Invalid/);
    await assert.rejects(avatarSave(ctx, ada, "avatars/1/missing.jpg"), /finish uploading/);
    files.set("public/avatars/1/bad.jpg", { data: new Uint8Array([1, 2, 3, 4]).buffer });
    await assert.rejects(avatarSave(ctx, ada, "avatars/1/bad.jpg"), /not a valid picture/);
    files.set("public/avatars/1/ok.jpg", { data: new Uint8Array([0xff, 0xd8, 0xff, 0xe0]).buffer });
    const saved = await avatarSave(ctx, ada, "avatars/1/ok.jpg");
    assert.equal((await myProfile(ctx, ada)).avatarUrl, saved.avatarUrl);
    await avatarRemove(ctx, ada);
    assert.equal((await myProfile(ctx, ada)).avatarUrl, null);
  });
  void boss;
  console.log(`${passed} passed`);
};
run().catch((e) => { console.error(e); process.exit(1); });
