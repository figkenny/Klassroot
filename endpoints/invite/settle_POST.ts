import { db } from "../../helpers/db";
import { notify } from "../../helpers/notify";
import { reverseStaleCommissions, settleCommissions } from "../../helpers/inviteCommission";
import { formatNaira } from "../../helpers/formatNaira";
import { runEndpoint } from "../../helpers/runEndpoint";
import type { OutputType } from "./settle_POST.schema";

// Called after someone joins something: pays the commission to whoever invited them (once per payment), and takes back
// commissions on payments that were refunded.
export async function handle(request: Request) {
  return runEndpoint(request, { rule: "any" }, async (actor) => {
    const paid = await db.transaction().execute(async (trx) => {
      await reverseStaleCommissions(trx, { inviteeId: actor.id });
      return settleCommissions(trx, actor.id);
    });
    for (const p of paid) {
      await notify(p.inviterId, {
        type: "invite",
        title: "You earned an invite commission",
        body: `${p.inviteeName} joined "${p.title}" with your invite. You earned ${formatNaira(p.commissionKobo)}.`,
        link: "/dashboard",
      });
    }
    return { paid: paid.length } satisfies OutputType;
  });
}