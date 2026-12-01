import type { WriteOp } from "./firestore";
// One row in the admin audit log, to be committed together with the action it records.
export const auditWrite = (a: { actorId: number; action: string; targetType: string; targetId: number | string; detail: string }, now = new Date()): WriteOp => ({
  type: "set",
  path: `auditLog/${crypto.randomUUID().replace(/-/g, "")}`,
  data: { ...a, createdAt: now },
});
