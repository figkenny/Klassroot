import { db } from "../helpers/db";
import { getBalanceKobo } from "../helpers/getBalanceKobo";
import { getWithdrawableKobo } from "../helpers/getWithdrawableKobo";
import { getFinanceRole } from "../helpers/financeTeam";
import { getInviteBps } from "../helpers/inviteCommission";
import { isSupportAgent } from "../helpers/supportAgents";
import { runEndpoint } from "../helpers/runEndpoint";
import { tutorBadge } from "../helpers/tutorRules";
import type { OutputType } from "./me_GET.schema";

export async function handle(request: Request) {
  return runEndpoint(request, { rule: "any" }, async (actor) => {
    const u = await db.selectFrom("users").select("avatarUrl").where("id", "=", actor.id).executeTakeFirstOrThrow();
    const app = await db
      .selectFrom("tutorApplications")
      .select(["status", "grandfathered", "trainingPassedAt", "feePaidAt"])
      .where("userId", "=", actor.id)
      .executeTakeFirst();
    return {
      ...actor,
      tutorBadge: tutorBadge(app ?? null),
      avatarUrl: u.avatarUrl,
      balanceKobo: await getBalanceKobo(db, actor.id),
      withdrawableKobo: (await getWithdrawableKobo(db, actor.id)).withdrawableKobo,
      isSupportAgent: await isSupportAgent(actor.id),
      financeRole: await getFinanceRole(actor.id),
      invitePercent: (await getInviteBps(db)) / 100,
    } satisfies OutputType;
  });
}