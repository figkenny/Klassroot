import { db } from "../../helpers/db";
import { formatNaira } from "../../helpers/formatNaira";
import { getBalanceKobo } from "../../helpers/getBalanceKobo";
import { HttpError } from "../../helpers/HttpError";
import { notify } from "../../helpers/notify";
import { isPlanMonths, planLabel, subscriptionEnd } from "../../helpers/pastQuestions";
import { getPqExpiry, getPqPrices } from "../../helpers/pqAccess";
import { runEndpoint } from "../../helpers/runEndpoint";
import { schema, type OutputType } from "./subscribe_POST.schema";

// Subscribing (or renewing) pays from the member's balance. New time is added on to whatever is left.
export async function handle(request: Request) {
  return runEndpoint(request, { rule: "any", schema }, async (actor, input) => {
    if (actor.role === "admin") throw new HttpError(403, "Admin accounts already have full access.");
    if (!isPlanMonths(input.months)) throw new HttpError(400, "Choose one of the plans.");
    const price = (await getPqPrices())[input.months];

    const done = await db.transaction().execute(async (trx) => {
      await trx.selectFrom("users").select("id").where("id", "=", actor.id).forUpdate().execute();
      const balance = await getBalanceKobo(trx, actor.id);
      if (balance < price) throw new HttpError(400, "Insufficient Balance, Add Funds to Your Account");
      const now = new Date();
      const current = await getPqExpiry(trx, actor.id);
      const expiresAt = subscriptionEnd(current, input.months, now);
      await trx
        .insertInto("ledgerEntries")
        .values({ userId: actor.id, kind: "pq_subscription", amountKobo: -price, note: `Past Questions subscription (${planLabel(input.months)})` })
        .execute();
      await trx
        .insertInto("pqSubscriptions")
        .values({ userId: actor.id, months: input.months, priceKobo: price, startsAt: current && current.getTime() > now.getTime() ? current : now, expiresAt })
        .execute();
      return { expiresAt, balanceKobo: balance - price };
    });
    await notify(actor.id, {
      type: "pq",
      title: "Past Questions unlocked",
      body: `${formatNaira(price)} paid. You have access until ${done.expiresAt.toLocaleDateString("en-NG", { timeZone: "Africa/Lagos", day: "numeric", month: "long", year: "numeric" })}.`,
      link: "/dashboard?tab=practice",
    });
    return { expiresAt: done.expiresAt.toISOString(), balanceKobo: done.balanceKobo } satisfies OutputType;
  });
}
