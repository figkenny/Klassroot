import { db } from "../../helpers/db";
import { logAudit } from "../../helpers/logAudit";
import { SETTING_TUTOR_RECRUIT_BPS, clampRecruitBps } from "../../helpers/tutorRecruitRules";
import { runEndpoint } from "../../helpers/runEndpoint";
import { schema, type OutputType } from "./tutor_recruit_setting_POST.schema";

// The percentage of a tutor's earnings paid to the member who invited the tutor (0 switches it off).
// It only affects future payments; commissions already paid are left as they are.
export async function handle(request: Request) {
  return runEndpoint(request, { rule: "admin", schema }, async (actor, input) => {
    const bps = clampRecruitBps(Math.round(input.percent * 100));
    await db
      .insertInto("appSettings")
      .values({ key: SETTING_TUTOR_RECRUIT_BPS, value: String(bps) })
      .onConflict((oc) => oc.column("key").doUpdateSet({ value: String(bps) }))
      .execute();
    await logAudit(db, { actorId: actor.id, action: "tutor_recruit_commission_set", targetType: "setting", targetId: 0, detail: `${bps / 100}%` });
    return { ok: true } satisfies OutputType;
  });
}
