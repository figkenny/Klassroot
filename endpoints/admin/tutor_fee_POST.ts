import { db } from "../../helpers/db";
import { HttpError } from "../../helpers/HttpError";
import { logAudit } from "../../helpers/logAudit";
import { notify } from "../../helpers/notify";
import { runEndpoint } from "../../helpers/runEndpoint";
import { schema, type OutputType } from "./tutor_fee_POST.schema";

// Admin: set the platform fee for one tutor (₦0 waives it). The tutor still applies, takes the course and passes the exam;
// only the payment changes. Not possible once the fee has been paid.
export async function handle(request: Request) {
  return runEndpoint(request, { rule: "admin", schema }, async (actor, input) => {
    const a = await db
      .selectFrom("tutorApplications")
      .select(["id", "userId", "status", "grandfathered", "feePaidAt", "trainingPassedAt"])
      .where("id", "=", input.id)
      .executeTakeFirst();
    if (!a) throw new HttpError(404, "Application not found");
    if (a.grandfathered) throw new HttpError(409, "This tutor is already fully active. No fee is due.");
    if (a.feePaidAt) throw new HttpError(409, "The fee has already been settled.");
    await db.transaction().execute(async (trx) => {
      await trx.updateTable("tutorApplications").set({ feeOverrideKobo: input.feeKobo }).where("id", "=", a.id).execute();
      await logAudit(trx, {
        actorId: actor.id,
        action: "tutor.fee_set",
        targetType: "tutor_application",
        targetId: a.id,
        detail: input.feeKobo === null ? "standard fee" : `${input.feeKobo} kobo`,
      });
    });
    // a tutor who has already passed hears about it straight away
    if (a.trainingPassedAt) {
      await notify(a.userId, {
        type: "tutor_decision",
        title: input.feeKobo === 0 ? "Your platform fee is waived" : "Your platform fee was updated",
        body:
          input.feeKobo === 0
            ? "Open Classes, then Teach, to get your appointment letter and start teaching. There is nothing to pay."
            : `Open Classes, then Teach, to see your platform fee and get your appointment letter.`,
        link: "/dashboard",
      });
    }
    return { ok: true } satisfies OutputType;
  });
}
