import { db } from "../../helpers/db";
import { logAudit } from "../../helpers/logAudit";
import { setKpRate } from "../../helpers/kpEngine";
import { runEndpoint } from "../../helpers/runEndpoint";
import { schema, type OutputType } from "./kp_rate_POST.schema";

export async function handle(request: Request) {
  return runEndpoint(request, { rule: "admin", schema }, async (actor, input) => {
    await setKpRate(input.ngnPerUsd);
    await logAudit(db, { actorId: actor.id, action: "kp.rate_set", targetType: "kp", targetId: "rate", detail: `₦${input.ngnPerUsd} to $1 for showing points in dollars` });
    return { ok: true } satisfies OutputType;
  });
}
