import { db } from "../../helpers/db";
import { HttpError } from "../../helpers/HttpError";
import { logAudit } from "../../helpers/logAudit";
import { notify } from "../../helpers/notify";
import { runEndpoint } from "../../helpers/runEndpoint";
import { schema, type OutputType } from "./withdrawal_POST.schema";

export async function handle(request: Request) {
  return runEndpoint(request, { rule: "admin", schema }, async (actor, input) => {
    const wdInfo = await db.transaction().execute(async (trx) => {
      const wd = await trx
        .selectFrom("withdrawals")
        .select(["id", "userId", "amountKobo", "status"])
        .where("id", "=", input.id)
        .forUpdate()
        .executeTakeFirst();
      if (!wd) throw new HttpError(404, "Withdrawal not found");
      if (wd.status !== "pending") throw new HttpError(409, "Already processed");

      await trx
        .updateTable("withdrawals")
        .set({ status: input.approve ? "paid" : "rejected", processedAt: new Date() })
        .where("id", "=", wd.id)
        .execute();
      if (!input.approve) {
        await trx
          .insertInto("ledgerEntries")
          .values({
            userId: wd.userId,
            kind: "withdrawal_refund",
            amountKobo: wd.amountKobo,
            note: "Withdrawal rejected, balance returned",
          })
          .execute();
      }
      await logAudit(trx, {
        actorId: actor.id,
        action: input.approve ? "withdrawal.paid" : "withdrawal.rejected",
        targetType: "withdrawal",
        targetId: wd.id,
        detail: `user ${wd.userId}, amount ${wd.amountKobo} kobo`,
      });
      return { userId: wd.userId, amountKobo: wd.amountKobo };
    });
    await notify(wdInfo.userId, {
      type: input.approve ? "withdrawal_paid" : "withdrawal_failed",
      title: input.approve ? "Withdrawal paid" : "Withdrawal rejected",
      body: input.approve
        ? "Your withdrawal has been paid to your bank account."
        : "Your withdrawal was rejected and the money was returned to your balance.",
      link: "/dashboard",
    });
    return { ok: true } satisfies OutputType;
  });
}