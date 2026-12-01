import { db } from "../../helpers/db";
import { HttpError } from "../../helpers/HttpError";
import { logAudit } from "../../helpers/logAudit";
import { notify } from "../../helpers/notify";
import { runEndpoint } from "../../helpers/runEndpoint";
import { schema, type OutputType } from "./finance_remove_POST.schema";

export async function handle(request: Request) {
  return runEndpoint(request, { rule: "admin", schema }, async (actor, input) => {
    const removed = await db.deleteFrom("financeTeam").where("userId", "=", input.userId).returning("userId").executeTakeFirst();
    if (!removed) throw new HttpError(404, "That person isn't in the Finance Department.");
    await logAudit(db, { actorId: actor.id, action: "finance.member_removed", targetType: "user", targetId: input.userId });
    await notify(input.userId, { type: "finance_team", title: "You left the Finance Department", body: "You no longer have access to withdrawals." });
    return { ok: true } satisfies OutputType;
  });
}
