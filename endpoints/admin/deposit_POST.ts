import { db } from "../../helpers/db";
import { HttpError } from "../../helpers/HttpError";
import { logAudit } from "../../helpers/logAudit";
import { notify } from "../../helpers/notify";
import { REFERRAL_MIN_DEPOSIT_KOBO, rewardReferral } from "../../helpers/rewardReferral";
import { runEndpoint } from "../../helpers/runEndpoint";
import { schema, type OutputType } from "./deposit_POST.schema";

export async function handle(request: Request) {
  return runEndpoint(request, { rule: "admin", schema }, async (actor, input) => {
    const depInfo = await db.transaction().execute(async (trx) => {
      const dep = await trx
        .selectFrom("deposits")
        .select(["id", "userId", "amountKobo", "reference", "status", "provider"])
        .where("id", "=", input.id)
        .forUpdate()
        .executeTakeFirst();
      if (!dep) throw new HttpError(404, "Deposit not found");
      if (dep.status !== "pending") throw new HttpError(409, "Already processed");
      if (dep.provider) throw new HttpError(400, "Online payments are confirmed automatically by the payment provider.");

      await trx
        .updateTable("deposits")
        .set({ status: input.approve ? "confirmed" : "rejected", processedAt: new Date() })
        .where("id", "=", dep.id)
        .execute();
      if (input.approve) {
        await trx
          .insertInto("ledgerEntries")
          .values({
            userId: dep.userId,
            kind: "deposit",
            amountKobo: dep.amountKobo,
            note: `Deposit ${dep.reference}`,
          })
          .execute();
      }
      await logAudit(trx, {
        actorId: actor.id,
        action: input.approve ? "deposit.confirmed" : "deposit.rejected",
        targetType: "deposit",
        targetId: dep.id,
        detail: `user ${dep.userId}, amount ${dep.amountKobo} kobo, ref ${dep.reference}`,
      });
      return { userId: dep.userId, amountKobo: dep.amountKobo };
    });
    await notify(depInfo.userId, {
      type: input.approve ? "payment" : "deposit_rejected",
      title: input.approve ? "Deposit received" : "Deposit not confirmed",
      body: input.approve
        ? "Your deposit was confirmed and your balance has been updated."
        : "We could not confirm your deposit. Message the Admin if you made a transfer.",
      link: "/dashboard",
    });
    if (input.approve && depInfo.amountKobo >= REFERRAL_MIN_DEPOSIT_KOBO) await rewardReferral(depInfo.userId);
    return { ok: true } satisfies OutputType;
  });
}