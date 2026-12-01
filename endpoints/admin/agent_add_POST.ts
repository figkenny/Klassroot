import { sql } from "kysely";
import { db } from "../../helpers/db";
import { HttpError } from "../../helpers/HttpError";
import { logAudit } from "../../helpers/logAudit";
import { notify } from "../../helpers/notify";
import { runEndpoint } from "../../helpers/runEndpoint";
import { schema, type OutputType } from "./agent_add_POST.schema";

// Admin recruits a member into the customer support team. They need an account first.
export async function handle(request: Request) {
  return runEndpoint(request, { rule: "admin", schema }, async (actor, input) => {
    const user = await db
      .selectFrom("users")
      .select(["id", "displayName", "role"])
      .where(sql<boolean>`lower(email) = ${input.email}`)
      .executeTakeFirst();
    if (!user) throw new HttpError(404, "No member has that email yet. Ask them to sign up first, then add them.");
    if (user.role === "admin") throw new HttpError(400, "Admins already see every complaint.");
    const added = await db
      .insertInto("supportAgents")
      .values({ userId: user.id, addedBy: actor.id })
      .onConflict((oc) => oc.column("userId").doNothing())
      .returning("userId")
      .executeTakeFirst();
    if (!added) throw new HttpError(409, "They are already on the support team.");
    await logAudit(db, { actorId: actor.id, action: "support.agent_added", targetType: "user", targetId: user.id, detail: user.displayName });
    await notify(user.id, {
      type: "support_team",
      title: "You joined the customer support team",
      body: "Complaints from members will be assigned to you. Open the Support desk to start.",
      link: "/support-desk",
    });
    return { name: user.displayName } satisfies OutputType;
  });
}