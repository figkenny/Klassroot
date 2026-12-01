import { db } from "../../helpers/db";
import { logAudit } from "../../helpers/logAudit";
import { setSetting } from "../../helpers/offerwallSettings";
import { SETTING_PQ_PRICES } from "../../helpers/pqAccess";
import { runEndpoint } from "../../helpers/runEndpoint";
import { schema, type OutputType } from "./pq_prices_POST.schema";

// New prices apply to future purchases only. Existing subscriptions keep running.
export async function handle(request: Request) {
  return runEndpoint(request, { rule: "admin", schema }, async (actor, input) => {
    const value = JSON.stringify({ 1: input.oneMonthKobo, 3: input.threeMonthsKobo, 12: input.twelveMonthsKobo });
    await setSetting(SETTING_PQ_PRICES, value);
    await logAudit(db, { actorId: actor.id, action: "pq_prices_changed", targetType: "setting", targetId: SETTING_PQ_PRICES, detail: value });
    return { ok: true } satisfies OutputType;
  });
}
