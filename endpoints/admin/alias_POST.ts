import { db } from "../../helpers/db";
import { HttpError } from "../../helpers/HttpError";
import { runEndpoint } from "../../helpers/runEndpoint";
import { schema, type OutputType } from "./alias_POST.schema";

// Admin: give a member a private identity (a public name and no photo) or take it away again.
export async function handle(request: Request) {
  return runEndpoint(request, { rule: "admin", schema }, async (actor, input) => {
    const u = await db.selectFrom("users").select(["id", "displayName", "role"]).where("email", "=", input.email).executeTakeFirst();
    if (!u) throw new HttpError(404, "No member has that email address.");
    if (u.role === "admin") throw new HttpError(400, "Admin accounts already appear as Klassroot.");
    if (input.alias === null) {
      await db.deleteFrom("staffAliases").where("userId", "=", u.id).execute();
    } else {
      await db
        .insertInto("staffAliases")
        .values({ userId: u.id, alias: input.alias, setBy: actor.id })
        .onConflict((oc) => oc.column("userId").doUpdateSet({ alias: input.alias as string, setBy: actor.id }))
        .execute();
    }
    await db
      .insertInto("auditLogs")
      .values({ actorId: actor.id, action: input.alias === null ? "private_identity_removed" : "private_identity_set", targetType: "user", targetId: String(u.id), detail: input.alias })
      .execute();
    return { ok: true, name: u.displayName } satisfies OutputType;
  });
}
