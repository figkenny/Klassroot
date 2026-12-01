import assert from "node:assert/strict";
import { makeCtx } from "../context";
import { runScheduled } from "../scheduled";
import { makeFakeFirebase } from "./fakeFirestore";

(async () => {
  const fb = await makeFakeFirebase();
  const ctx = makeCtx({ ...fb.env, JWT_SECRET: "s".repeat(32) }, fb.fetchImpl);
  console.log("scheduled");
  const r = await runScheduled(ctx);
  assert.deepEqual(r.failed, []);
  console.log("  ok  runs on an empty database without failing\n\n1 passed");
})().catch((e) => { console.error(e); process.exit(1); });
