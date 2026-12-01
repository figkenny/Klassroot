import assert from "node:assert/strict";
import { makeCtx } from "../context";
import { channelsFor, publish, realtimeLastSeen, realtimeToken, signRealtimeToken, verifyRealtimeToken } from "../realtime";
import { HubCore, type HubSocket } from "../realtimeCore";
import { makeFakeFirebase } from "./fakeFirestore";

let passed = 0;
const test = async (name: string, fn: () => Promise<void>) => { await fn(); passed++; console.log(`  ok  ${name}`); };
const run = async () => {
  const fb = await makeFakeFirebase();
  const ctx = makeCtx({ ...fb.env, JWT_SECRET: "s".repeat(32) }, fb.fetchImpl);
  console.log("realtime");
  const all: HubSocket[] = [];
  const kv = new Map<string, unknown>();
  let clock = 1_000_000;
  const hub = new HubCore(() => all, { get: async <T,>(k: string) => kv.get(k) as T | undefined, put: async (k, v) => void kv.set(k, v) }, () => clock);
  const mk = (userId: string, grants: string[]) => {
    const got: any[] = [];
    const s: HubSocket = { att: { userId, grants, subs: [] }, send: (t) => got.push(JSON.parse(t)), save(a) { s.att = a; } };
    all.push(s);
    return { s, got };
  };
  const drop = async (x: { s: HubSocket }) => { await hub.close(x.s); all.splice(all.indexOf(x.s), 1); };

  await test("token checks signature and expiry", async () => {
    const t = await signRealtimeToken("k", { userId: "1", channels: ["user:1"], exp: 2000 });
    assert.equal((await verifyRealtimeToken("k", t, 1_000_000))?.userId, "1");
    assert.equal(await verifyRealtimeToken("other", t, 1_000_000), null);
    assert.equal(await verifyRealtimeToken("k", t, 3_000_000), null);
    assert.equal(await verifyRealtimeToken("k", t.slice(0, -2) + "00", 1_000_000), null);
  });
  await test("messages reach only granted, subscribed listeners", async () => {
    const a = mk("1", ["user:1", "classroom:9"]), b = mk("2", ["user:2"]);
    hub.subscribe(a.s, "user:1"); hub.subscribe(a.s, "user:2"); hub.subscribe(b.s, "user:1"); hub.subscribe(b.s, "user:2");
    assert.equal(hub.publish("user:1", { kind: "x" }), 1);
    assert.deepEqual(a.got.at(-1), { channel: "user:1", data: { kind: "x" } });
    assert.equal(b.got.length, 0);
    assert.equal(hub.publish("user:2", {}), 1);
    await drop(a); await drop(b);
  });
  await test("presence: observers get snapshot, join and leave; members see nothing; last seen is kept", async () => {
    const watcher = mk("9", ["__presence_in:online", "__presence_of:online"]);
    const ada = mk("1", ["__presence_in:online"]);
    hub.subscribe(watcher.s, "__presence_batch_of:online");
    assert.deepEqual(watcher.got[0].presence, { type: "snapshot", members: [], count: 0 });
    hub.subscribe(ada.s, "__presence_in:online");
    assert.deepEqual(watcher.got.at(-1).presence, { type: "join", userId: "1", count: 1 });
    assert.equal(ada.got.length, 0);
    hub.subscribe(ada.s, "__presence_of:online"); // not granted
    assert.equal(ada.got.length, 0);
    const second = mk("1", ["__presence_in:online"]);
    hub.subscribe(second.s, "__presence_in:online");
    assert.equal(watcher.got.length, 2); // same person again: no new join
    await drop(second);
    assert.equal(watcher.got.length, 2); // still here on the first connection
    clock += 5000;
    await drop(ada);
    assert.deepEqual(watcher.got.at(-1).presence, { type: "leave", userId: "1", count: 0 });
    assert.deepEqual(await hub.lastSeen("online", ["1", "2"]), { "1": 1005 });
    const late = mk("3", ["__presence_in:online"]);
    hub.subscribe(late.s, "__presence_in:online");
    assert.deepEqual(await hub.lastSeen("online", ["3"]), {});
    await hub.unsubscribe(late.s, "__presence_in:online");
    assert.equal(watcher.got.at(-1).presence.type, "leave");
    await drop(late); await drop(watcher);
  });
  await test("token grants come from the user's classes only; publish and last seen go through the hub", async () => {
    fb.seed("classrooms/4", { id: 4, tutorId: 1 });
    fb.seed("classEnrollments/5_2", { id: 1, classroomId: 5, studentId: 2 });
    const g1 = await channelsFor(ctx, 1), g2 = await channelsFor(ctx, 2);
    assert.ok(g1.includes("classroom:4") && !g1.includes("classroom:5"));
    assert.ok(g2.includes("classroom:5") && g2.includes("__presence_in:5") && !g2.includes("classroom:4"));
    const t = await realtimeToken(ctx, { id: 2 }, new Request("https://klassroot.com/_api/_realtime/token"));
    assert.equal(t.wssEndpoint, "wss://klassroot.com/_realtime/ws");
    assert.deepEqual((await verifyRealtimeToken(ctx.env.JWT_SECRET, t.token))?.channels, g2);
    const sent: string[] = [];
    const env = { ...ctx.env, REALTIME: { idFromName: (n: string) => n, get: () => ({ fetch: async (r: Request) => { sent.push(new URL(r.url).pathname + " " + (await r.text())); return Response.json({ lastSeen: { "7": 5 } }); } }) } };
    const c2 = { ...ctx, env };
    await publish(c2, "classroom:5", { kind: "board" });
    assert.match(sent[0], /^\/publish .*classroom:5/);
    await publish(ctx, "classroom:5", {}); // no hub: quietly does nothing
    assert.deepEqual(await realtimeLastSeen(c2, { id: 2 }, { channel: "__presence:5", userIds: ["7"] }), { lastSeen: { "7": 5 } });
    await assert.rejects(realtimeLastSeen(c2, { id: 2 }, { channel: "__presence:4", userIds: ["7"] }), /can't see/);
  });
};
run().then(() => console.log(`\n${passed} passed`)).catch((e) => { console.error(e); process.exit(1); });
