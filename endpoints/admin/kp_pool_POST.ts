import { db } from "../../helpers/db";
import { logAudit } from "../../helpers/logAudit";
import { setKpDailyPool } from "../../helpers/kpEngine";
import { runEndpoint } from "../../helpers/runEndpoint";
import { schema, type OutputType } from "./kp_pool_POST.schema";

export async function handle(request: Request) {
  return runEndpoint(request, { rule: "admin", schema }, async (actor, input) => {
    await setKpDailyPool(input.dailyPool);
    await logAudit(db, { actorId: actor.id, action: "kp.pool_set", targetType: "kp", targetId: "pool", detail: `${input.dailyPool} KP a day in season 1` });
    return { ok: true } satisfies OutputType;
  });
}
