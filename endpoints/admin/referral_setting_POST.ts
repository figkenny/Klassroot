import { db } from "../../helpers/db";
import { logAudit } from "../../helpers/logAudit";
import { runEndpoint } from "../../helpers/runEndpoint";
import { schema, type OutputType } from "./referral_setting_POST.schema";

export async function handle(request: Request) {
  return runEndpoint(request, { rule: "admin", schema }, async (actor, input) => {
    await db.transaction().execute(async (trx) => {
      const prev = await trx
        .selectFrom("appSettings")
        .select("value")
        .where("key", "=", "referral_reward_kobo")
        .executeTakeFirst();
      await trx
        .insertInto("appSettings")
        .values({ key: "referral_reward_kobo", value: String(input.rewardKobo) })
        .onConflict((oc) => oc.column("key").doUpdateSet({ value: String(input.rewardKobo) }))
        .execute();
      await logAudit(trx, {
        actorId: actor.id,
        action: "settings.referral_reward",
        targetType: "setting",
        targetId: "referral_reward_kobo",
        detail: `from ${prev?.value ?? "0"} to ${input.rewardKobo} kobo`,
      });
    });
    return { ok: true } satisfies OutputType;
  });
}