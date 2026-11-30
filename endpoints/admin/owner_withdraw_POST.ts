import { sql } from "kysely";
import { db } from "../../helpers/db";
import { HttpError } from "../../helpers/HttpError";
import { formatNaira } from "../../helpers/formatNaira";
import { logAudit } from "../../helpers/logAudit";
import { getFreshIncomeKobo } from "../../helpers/ownerIncome";
import { runEndpoint } from "../../helpers/runEndpoint";
import { schema, type OutputType } from "./owner_withdraw_POST.schema";

// Admin: set aside part of Klassroot's own earnings to be paid to the admin's bank account.
// The request is recorded as "pending"; the admin marks it paid once the transfer is made.
// It can never exceed what has been earned minus what was already withdrawn or is waiting.
export async function handle(request: Request) {
  return runEndpoint(request, { rule: "admin", schema }, async (actor, input) => {
    // the earnings figure is worked out fresh (not the 60-second dashboard copy) before any money is set aside
    const earned = await getFreshIncomeKobo();
    const id = await db.transaction().execute(async (trx) => {
      // one owner withdrawal at a time, so two requests can't spend the same earnings
      await sql`select pg_advisory_xact_lock(7740001)`.execute(trx);
      const used = await trx
        .selectFrom("ownerWithdrawals")
        .select(sql<number>`coalesce(sum(amount_kobo), 0)::int`.as("total"))
        .where("status", "in", ["pending", "paid"])
        .executeTakeFirstOrThrow();
      const available = Math.max(0, earned - used.total);
      if (input.amountKobo > available) {
        throw new HttpError(400, `You can withdraw up to ${formatNaira(available)} of your earnings right now.`);
      }
      const row = await trx
        .insertInto("ownerWithdrawals")
        .values({
          adminId: actor.id,
          amountKobo: input.amountKobo,
          bankName: input.bankName,
          accountNumber: input.accountNumber,
          accountName: input.accountName,
        })
        .returning("id")
        .executeTakeFirstOrThrow();
      return row.id;
    });
    await logAudit(db, { actorId: actor.id, action: "owner_withdrawal_requested", targetType: "owner_withdrawal", targetId: id, detail: formatNaira(input.amountKobo) });
    return { id } satisfies OutputType;
  });
}
