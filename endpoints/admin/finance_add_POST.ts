import { sql } from "kysely";
import { db } from "../../helpers/db";
import { HttpError } from "../../helpers/HttpError";
import { logAudit } from "../../helpers/logAudit";
import { notify } from "../../helpers/notify";
import { runEndpoint } from "../../helpers/runEndpoint";
import { schema, type OutputType } from "./finance_add_POST.schema";

// Admin adds a registered member to the Finance Department by email.
export async function handle(request: Request) {
  return runEndpoint(request, { rule: "admin", schema }, async (actor, input) => {
    const user = await db
      .selectFrom("users")
      .select(["id", "displayName", "role"])
      .where(sql<boolean>`lower(email) = ${input.email}`)
      .executeTakeFirst();
    if (!user) throw new HttpError(404, "No member has that email yet. Ask them to sign up first, then add them.");
    if (user.role === "admin") throw new HttpError(400, "Admins already have full access to Finance.");

    await db.transaction().execute(async (trx) => {
      if (input.role === "head") {
        // only one head at a time: the previous head becomes an ordinary member
        await trx.updateTable("financeTeam").set({ role: "member" }).where("role", "=", "head").where("userId", "<>", user.id).execute();
      }
      await trx
        .insertInto("financeTeam")
        .values({ userId: user.id, role: input.role, addedBy: actor.id })
        .onConflict((oc) => oc.column("userId").doUpdateSet({ role: input.role }))
        .execute();
      await logAudit(trx, {
        actorId: actor.id,
        action: input.role === "head" ? "finance.head_set" : "finance.member_added",
        targetType: "user",
        targetId: user.id,
        detail: user.displayName,
      });
    });
    await notify(user.id, {
      type: "finance_team",
      title: input.role === "head" ? "You are now the Head of Finance" : "You joined the Finance Department",
      body:
        input.role === "head"
          ? "All withdrawal requests now come to you for payment. Open Finance to start."
          : "You can see withdrawal requests and handle payment complaints. Open Finance to start.",
      link: "/finance",
    });
    return { name: user.displayName, role: input.role } satisfies OutputType;
  });
}
