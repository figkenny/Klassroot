import { db } from "../../helpers/db";
import { myInviteEarnings } from "../../helpers/inviteCommission";
import { runEndpoint } from "../../helpers/runEndpoint";
import type { OutputType } from "./mine_GET.schema";

export async function handle(request: Request) {
  return runEndpoint(request, { rule: "any" }, async (actor) => (await db.transaction().execute((trx) => myInviteEarnings(trx, actor.id))) satisfies OutputType);
}