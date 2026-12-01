import { sql } from "kysely";
import { accountState } from "../../helpers/accountStatus";
import { db } from "../../helpers/db";
import { formatNaira } from "../../helpers/formatNaira";
import { getBalanceKobo } from "../../helpers/getBalanceKobo";
import { HttpError } from "../../helpers/HttpError";
import { notify } from "../../helpers/notify";
import { runEndpoint } from "../../helpers/runEndpoint";
import {
  MAX_TRANSFERS_PER_DAY,
  MAX_TRANSFER_KOBO,
  MAX_TRANSFER_TOTAL_PER_DAY_KOBO,
  MIN_TRANSFER_KOBO,
  cleanEmail,
  maskedName,
  validTransferAmount,
} from "../../helpers/transferRules";
import { schema, type OutputType } from "./send_POST.schema";

// Sending money to another member. Both balances change in ONE transaction, and both accounts are locked
// (in a fixed order, so two people paying each other at once can't deadlock).
export async function handle(request: Request) {
  return runEndpoint(request, { rule: "any", schema }, async (actor, input) => {
    if (actor.role === "admin") throw new HttpError(403, "Admin accounts can't send money to members.");
    if (!validTransferAmount(input.amountKobo)) {
      throw new HttpError(400, `You can send between ${formatNaira(MIN_TRANSFER_KOBO)} and ${formatNaira(MAX_TRANSFER_KOBO)} at a time.`);
    }

    const done = await db.transaction().execute(async (trx) => {
      const to = await trx
        .selectFrom("users")
        .select(["id", "displayName", "role", "suspendedUntil", "removedAt"])
        .where(sql`lower(email)`, "=", cleanEmail(input.email))
        .executeTakeFirst();
      if (!to || to.role === "admin" || accountState(to) !== "active") throw new HttpError(404, "We couldn't find an active member with that email.");
      if (to.id === actor.id) throw new HttpError(400, "You can't send money to yourself.");

      const ids = [actor.id, to.id].sort((a, b) => a - b);
      await trx.selectFrom("users").select("id").where("id", "in", ids).orderBy("id").forUpdate().execute();

      const day = await trx
        .selectFrom("walletTransfers")
        .select([sql<number>`count(*)::int`.as("n"), sql<number>`coalesce(sum(amount_kobo), 0)::int`.as("total")])
        .where("senderId", "=", actor.id)
        .where("createdAt", ">", new Date(Date.now() - 24 * 3600_000))
        .executeTakeFirstOrThrow();
      if (day.n >= MAX_TRANSFERS_PER_DAY) throw new HttpError(429, `You can make ${MAX_TRANSFERS_PER_DAY} transfers in 24 hours. Try again later.`);
      if (day.total + input.amountKobo > MAX_TRANSFER_TOTAL_PER_DAY_KOBO) {
        throw new HttpError(429, `You can send up to ${formatNaira(MAX_TRANSFER_TOTAL_PER_DAY_KOBO)} in 24 hours. Try again later.`);
      }

      const balance = await getBalanceKobo(trx, actor.id);
      if (balance < input.amountKobo) throw new HttpError(400, "Insufficient Balance, Add Funds to Your Account");

      await trx
        .insertInto("walletTransfers")
        .values({ senderId: actor.id, recipientId: to.id, amountKobo: input.amountKobo, note: input.note })
        .execute();
      await trx
        .insertInto("ledgerEntries")
        .values({ userId: actor.id, kind: "transfer_out", amountKobo: -input.amountKobo, note: `Sent to ${maskedName(to.displayName)}`.slice(0, 120) })
        .execute();
      await trx
        .insertInto("ledgerEntries")
        .values({ userId: to.id, kind: "transfer_in", amountKobo: input.amountKobo, note: `From ${maskedName(actor.displayName)}`.slice(0, 120) })
        .execute();
      return { toId: to.id, toName: maskedName(to.displayName), balanceKobo: balance - input.amountKobo };
    });

    await notify(done.toId, {
      type: "transfer",
      title: `${formatNaira(input.amountKobo)} received`,
      body: `${actor.displayName} sent you money${input.note ? `: "${input.note}"` : ""}. You can spend it on classes, courses and the Quiz Arena.`,
      link: "/dashboard?tab=wallet",
    });
    return { balanceKobo: done.balanceKobo, toName: done.toName } satisfies OutputType;
  });
}
