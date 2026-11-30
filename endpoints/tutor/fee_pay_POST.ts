import { db } from "../../helpers/db";
import { notify } from "../../helpers/notify";
import { runEndpoint } from "../../helpers/runEndpoint";
import { payTutorFee } from "../../helpers/tutorOnboarding";
import { schema, type OutputType } from "./fee_pay_POST.schema";

// Pays the one-time ₦5,000 tutor platform fee from the wallet, in a single transaction.
export async function handle(request: Request) {
  return runEndpoint(request, { rule: "worker", schema }, async (actor) => {
    const r = await db.transaction().execute((trx) => payTutorFee(trx, actor.id));
    await notify(actor.id, {
      type: "tutor_active",
      title: "You're a certified Klassroot tutor",
      body: "Your platform fee is paid. You can now open paid classes and create courses.",
      link: "/dashboard",
    });
    // tell whoever invited this tutor that their commission arrived
    if (r.recruit) {
      await notify(r.recruit.recruiterId, {
        type: "tutor_recruit_fee",
        title: "You earned a tutor commission",
        body: `${actor.displayName} paid the tutor platform fee. You earned ₦${(r.recruit.commissionKobo / 100).toLocaleString("en-NG")} (10%).`,
        link: "/dashboard?tab=recruit",
      });
    }
    return { ok: true, feeKobo: r.feeKobo } satisfies OutputType;
  });
}
