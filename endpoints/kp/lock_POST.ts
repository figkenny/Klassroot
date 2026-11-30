import { db } from "../../helpers/db";
import { HttpError } from "../../helpers/HttpError";
import { kpBalances } from "../../helpers/kpEngine";
import { runEndpoint } from "../../helpers/runEndpoint";
import { schema, type OutputType } from "./lock_POST.schema";

// Lock some points for 1, 7, 30 or 90 days to share in the lock bonus. Locked points cannot be spent until the lock ends.
export async function handle(request: Request) {
  return runEndpoint(request, { rule: "member", schema }, async (actor, input) => {
    await db.transaction().execute(async (trx) => {
      await trx.selectFrom("users").select("id").where("id", "=", actor.id).forUpdate().execute();
      const bal = await kpBalances(trx, actor.id);
      if (bal.available < input.amount) throw new HttpError(400, "You don't have that many free points.");
      await trx
        .insertInto("kpLocks")
        .values({ userId: actor.id, amount: input.amount, periodDays: input.days, unlockAt: new Date(Date.now() + input.days * 24 * 3600_000) })
        .execute();
    });
    return { ok: true } satisfies OutputType;
  });
}
