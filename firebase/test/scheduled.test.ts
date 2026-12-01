import assert from "node:assert/strict";
import { makeCtx } from "../context";
import { runScheduled } from "../scheduled";
import { makeFakeFirebase } from "./fakeFirestore";

(async () => {
  const fb = await makeFakeFirebase();
  const ctx = makeCtx({ ...fb.env, JWT_SECRET: "s".repeat(32) }, fb.fetchImpl);
  console.log("scheduled");
  fb.seed("sessions/old", { userId: 1, createdAt: new Date(0), lastAccessed: new Date(0), expiresAt: new Date(Date.now() - 1000) });
  fb.seed("sessions/live", { userId: 1, createdAt: new Date(), lastAccessed: new Date(), expiresAt: new Date(Date.now() + 3_600_000) });
  const r = await runScheduled(ctx);
  assert.equal(fb.has("sessions/old"), false);
  assert.equal(fb.has("sessions/live"), true);
  assert.deepEqual(r.failed, []);
  console.log("  ok  runs on an empty database without failing\n\n1 passed");
})().catch((e) => { console.error(e); process.exit(1); });
