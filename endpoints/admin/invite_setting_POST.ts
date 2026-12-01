import { db } from "../../helpers/db";
import { logAudit } from "../../helpers/logAudit";
import { clampBps } from "../../helpers/inviteRules";
import { SETTING_INVITE_BPS } from "../../helpers/inviteCommission";
import { runEndpoint } from "../../helpers/runEndpoint";
import { schema, type OutputType } from "./invite_setting_POST.schema";

// The percentage of what an invitee pays that the inviter earns (0 switches invite commissions off).
export async function handle(request: Request) {
  return runEndpoint(request, { rule: "admin", schema }, async (actor, input) => {
    const bps = clampBps(Math.round(input.percent * 100));
    await db
      .insertInto("appSettings")
      .values({ key: SETTING_INVITE_BPS, value: String(bps) })
      .onConflict((oc) => oc.column("key").doUpdateSet({ value: String(bps) }))
      .execute();
    await logAudit(db, { actorId: actor.id, action: "invite_commission_set", targetType: "setting", targetId: 0, detail: `${bps / 100}%` });
    return { ok: true } satisfies OutputType;
  });
}